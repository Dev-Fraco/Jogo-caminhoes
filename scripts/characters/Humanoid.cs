using Godot;
using System.Collections.Generic;

namespace EntregadorBR;

/// <summary>
/// Personagem humano 3D: modelo, aparência (cores de pele e roupa), animações,
/// acessórios (boné, capacete, bag de entrega) e ragdoll para quedas e atropelamentos.
/// O personagem olha para -Z (padrão do Godot).
/// </summary>
public partial class Humanoid : Node3D
{
	public const string AvatarModel = "avatar";
	public const string MichelleModel = "michelle";
	public const uint FirstPersonHiddenLayer = 1u << 1;   // camada 2: escondida na câmera em 1ª pessoa
	public const uint RagdollLayer = 1u << 4;             // camada 5

	private static readonly Shader RecolorShader = GD.Load<Shader>("res://shaders/recolor.gdshader");

	public string ModelKey { get; private set; }
	public Node3D Visual { get; private set; }
	public Node3D Model { get; private set; }
	public Skeleton3D Skeleton { get; private set; }
	public AnimationPlayer Anim { get; private set; }
	public Node3D HeadAnchor { get; private set; }
	public bool IsRagdoll { get; private set; }
	/// <summary>Altura do quadril na pose de repouso (em unidades locais, sem a escala de altura).</summary>
	public float HipsRestHeight { get; private set; } = 1f;

	private BoneAttachment3D _headAttach;
	private BoneAttachment3D _chestAttach;
	private Node3D _cap, _helmet, _bag;
	private PhysicalBoneSimulator3D _sim;
	private readonly List<PhysicalBone3D> _bones = new();
	private readonly Dictionary<PhysicalBone3D, int> _boneIds = new();
	private string _currentAnim = "";
	private readonly Dictionary<string, ShaderMaterial> _mats = new();

	public static Humanoid Create(string modelKey)
	{
		var h = new Humanoid { Name = "Humanoid" };
		h.Build(modelKey);
		return h;
	}

	private void Build(string modelKey)
	{
		ModelKey = modelKey;
		Visual = new Node3D { Name = "Visual" };
		AddChild(Visual);
		// Modelos glTF olham para +Z: gira 180° para olhar para -Z.
		Visual.RotationDegrees = new Vector3(0, 180, 0);

		string path = modelKey == MichelleModel ? "res://assets/characters/michelle.glb" : "res://assets/characters/avatar.glb";
		Model = GD.Load<PackedScene>(path).Instantiate<Node3D>();
		Visual.AddChild(Model);
		Skeleton = AnimRetargeter.FindSkeleton(Model);

		Anim = new AnimationPlayer { Name = "AnimationPlayer" };
		Model.AddChild(Anim);
		// Remove animações originais do modelo (ex.: dança da Michelle) e usa a biblioteca convertida.
		foreach (var child in Model.GetChildren())
			if (child is AnimationPlayer ap && ap != Anim) ap.QueueFree();
		Anim.AddAnimationLibrary("", AnimRetargeter.GetLibrary(modelKey, Model));
		Anim.Play("idle");
		_currentAnim = "idle";

		// Altura do quadril em relação aos pés (espaço local deste nó).
		var chain = Transform3D.Identity;
		for (Node n = Skeleton; n != null && n != this; n = n.GetParent())
			if (n is Node3D n3) chain = n3.Transform * chain;
		HipsRestHeight = (chain * Skeleton.GetBoneGlobalRest(BoneIdx("Hips")).Origin).Y;

		_headAttach = new BoneAttachment3D { BoneName = BoneName("Head") };
		Skeleton.AddChild(_headAttach);
		HeadAnchor = new Node3D { Name = "HeadAnchor", Position = new Vector3(0, 0.09f, 0.08f) };
		_headAttach.AddChild(HeadAnchor);

		_chestAttach = new BoneAttachment3D { BoneName = BoneName("Spine2") };
		Skeleton.AddChild(_chestAttach);

		foreach (var mi in MeshInstances())
		{
			mi.CastShadow = GeometryInstance3D.ShadowCastingSetting.On;
			if (IsHeadMesh(mi.Name)) mi.Layers = FirstPersonHiddenLayer;
		}
	}

	private string BoneName(string canon)
	{
		for (int i = 0; i < Skeleton.GetBoneCount(); i++)
			if (AnimRetargeter.Canon(Skeleton.GetBoneName(i)) == canon) return Skeleton.GetBoneName(i);
		return canon;
	}

	private int BoneIdx(string canon) => Skeleton.FindBone(BoneName(canon));

	private static bool IsHeadMesh(string name) =>
		name.Contains("Head") || name.Contains("Eye") || name.Contains("Teeth") || name.Contains("Beard") || name.Contains("Headwear");

	private IEnumerable<MeshInstance3D> MeshInstances()
	{
		foreach (var c in Skeleton.GetChildren())
			if (c is MeshInstance3D mi) yield return mi;
	}

	private MeshInstance3D FindMesh(string name)
	{
		foreach (var mi in MeshInstances())
			if (mi.Name == name) return mi;
		return null;
	}

	// ---------------------------------------------------------------- Aparência

	private void Recolor(string meshName, Color tint, float amount, float roughness = 0.85f)
	{
		var mi = FindMesh(meshName);
		if (mi == null || mi.Mesh == null) return;
		if (!_mats.TryGetValue(meshName, out var sm))
		{
			var orig = mi.GetActiveMaterial(0) as BaseMaterial3D;
			sm = new ShaderMaterial { Shader = RecolorShader };
			if (orig != null)
			{
				sm.SetShaderParameter("albedo_tex", orig.AlbedoTexture);
				if (orig.NormalEnabled && orig.NormalTexture != null)
				{
					sm.SetShaderParameter("normal_tex", orig.NormalTexture);
					sm.SetShaderParameter("use_normal", true);
				}
			}
			_mats[meshName] = sm;
			mi.SetSurfaceOverrideMaterial(0, sm);
		}
		sm.SetShaderParameter("tint", tint);
		sm.SetShaderParameter("recolor", amount);
		sm.SetShaderParameter("roughness_value", roughness);
	}

	public void ApplyAppearance(Appearance a)
	{
		Scale = Vector3.One * a.Height;
		if (ModelKey != AvatarModel)
			return; // Michelle: modelo de malha única, sem troca de roupa.

		Recolor("Wolf3D_Head", a.Skin, 0.9f, 0.6f);
		Recolor("Wolf3D_Body", a.Skin, 0.9f, 0.6f);
		Recolor("Wolf3D_Outfit_Top", a.Top, 1f);
		Recolor("Wolf3D_Outfit_Bottom", a.Bottom, 1f);
		Recolor("Wolf3D_Outfit_Footwear", a.Shoes, 1f, 0.5f);
		Recolor("Wolf3D_Headwear", a.HatColor, 1f);

		var beard = FindMesh("Wolf3D_Beard");
		if (beard != null) beard.Visible = a.Beard;
		var hat = FindMesh("Wolf3D_Headwear");
		if (hat != null) hat.Visible = a.Hat == 2 && !HelmetOn;

		if (a.Hat == 1)
		{
			_cap ??= BuildCap();
			_cap.Visible = !HelmetOn;
			SetColor(_cap, a.HatColor);
		}
		else if (_cap != null) _cap.Visible = false;

		_lastLook = a;
		if (_bag != null) SetColor(_bag.GetChild<MeshInstance3D>(0), a.BagColor);
	}

	private Appearance _lastLook;
	public bool HelmetOn { get; private set; }

	public void SetHelmet(bool on, Color color)
	{
		HelmetOn = on;
		if (on)
		{
			_helmet ??= BuildHelmet();
			SetColor(_helmet, color);
		}
		if (_helmet != null) _helmet.Visible = on;
		if (_lastLook != null) ApplyAppearance(_lastLook);
	}

	public void SetBag(bool on)
	{
		if (on && _bag == null) _bag = BuildBag();
		if (_bag != null) _bag.Visible = on;
		if (_bag != null && _lastLook != null) SetColor(_bag.GetChild<MeshInstance3D>(0), _lastLook.BagColor);
	}

	private static void SetColor(Node3D n, Color c)
	{
		if (n is MeshInstance3D mi && mi.MaterialOverride is StandardMaterial3D m) m.AlbedoColor = c;
		foreach (var ch in n.GetChildren())
			if (ch is MeshInstance3D cmi && cmi.MaterialOverride is StandardMaterial3D cm && cmi.HasMeta("tintable")) cm.AlbedoColor = c;
	}

	private static StandardMaterial3D Mat(Color c, float rough = 0.6f, float metal = 0f) =>
		new() { AlbedoColor = c, Roughness = rough, Metallic = metal };

	private Node3D BuildCap()
	{
		var root = new MeshInstance3D
		{
			Name = "Cap",
			Mesh = new SphereMesh { Radius = 0.105f, Height = 0.105f, IsHemisphere = true, RadialSegments = 24, Rings = 8 },
			MaterialOverride = Mat(Colors.Red, 0.8f),
			Position = new Vector3(0, 0.115f, 0.005f),
			Scale = new Vector3(1.0f, 0.95f, 1.12f),
			Layers = FirstPersonHiddenLayer,
		};
		var brim = new MeshInstance3D
		{
			Mesh = new CylinderMesh { TopRadius = 0.085f, BottomRadius = 0.085f, Height = 0.008f, RadialSegments = 20 },
			MaterialOverride = Mat(Colors.Red, 0.8f),
			Position = new Vector3(0, 0.0f, 0.1f),
			Scale = new Vector3(1.05f, 1f, 0.8f),
			RotationDegrees = new Vector3(-8, 0, 0),
			Layers = FirstPersonHiddenLayer,
		};
		brim.SetMeta("tintable", true);
		root.AddChild(brim);
		_headAttach.AddChild(root);
		return root;
	}

	private Node3D BuildHelmet()
	{
		var root = new MeshInstance3D
		{
			Name = "Helmet",
			Mesh = new SphereMesh { Radius = 0.155f, Height = 0.29f, RadialSegments = 24, Rings = 12 },
			MaterialOverride = Mat(Colors.White, 0.25f, 0.1f),
			Position = new Vector3(0, 0.085f, 0.0f),
			Scale = new Vector3(1f, 1.02f, 1.1f),
			Layers = FirstPersonHiddenLayer,
		};
		var visor = new MeshInstance3D
		{
			Mesh = new SphereMesh { Radius = 0.12f, Height = 0.12f, RadialSegments = 20, Rings = 8 },
			MaterialOverride = new StandardMaterial3D
			{
				AlbedoColor = new Color(0.05f, 0.05f, 0.08f, 0.75f),
				Transparency = BaseMaterial3D.TransparencyEnum.Alpha,
				Roughness = 0.05f, Metallic = 0.5f,
			},
			Position = new Vector3(0, -0.01f, 0.09f),
			Scale = new Vector3(1.05f, 0.6f, 0.65f),
			Layers = FirstPersonHiddenLayer,
		};
		root.AddChild(visor);
		_headAttach.AddChild(root);
		return root;
	}

	private Node3D BuildBag()
	{
		var root = new Node3D { Name = "Bag", Position = new Vector3(0, 0.02f, -0.27f) };
		var box = new MeshInstance3D
		{
			Mesh = new BoxMesh { Size = new Vector3(0.44f, 0.44f, 0.34f) },
			MaterialOverride = Mat(new Color(0.85f, 0.1f, 0.1f), 0.7f),
		};
		root.AddChild(box);
		var stripe = new MeshInstance3D
		{
			Mesh = new BoxMesh { Size = new Vector3(0.45f, 0.08f, 0.35f) },
			MaterialOverride = Mat(new Color(0.98f, 0.78f, 0.1f), 0.7f),
			Position = new Vector3(0, 0.12f, 0),
		};
		root.AddChild(stripe);
		var label = new Label3D
		{
			Text = "ENTREGA\nJÁ",
			FontSize = 40,
			OutlineSize = 0,
			Modulate = Colors.White,
			PixelSize = 0.0022f,
			Position = new Vector3(0, -0.04f, -0.175f),
			RotationDegrees = new Vector3(0, 180, 0),
		};
		root.AddChild(label);
		_chestAttach.AddChild(root);
		return root;
	}

	// ---------------------------------------------------------------- Animação

	public void Play(string anim, float blend = 0.25f, float speed = 1f)
	{
		if (IsRagdoll) return;
		Anim.SpeedScale = speed;
		if (_currentAnim == anim) return;
		_currentAnim = anim;
		Anim.Play(anim, blend);
	}

	public string CurrentAnim => _currentAnim;

	// ---------------------------------------------------------------- Ragdoll

	private sealed record RagBone(string Bone, string End, float Radius, float Mass, PhysicalBone3D.JointTypeEnum Joint);

	private static readonly RagBone[] RagBones =
	{
		new("Hips", "Spine1", 0.13f, 12f, PhysicalBone3D.JointTypeEnum.None),
		new("Spine2", "Neck", 0.14f, 14f, PhysicalBone3D.JointTypeEnum.Cone),
		new("Head", "HeadTop_End", 0.10f, 5f, PhysicalBone3D.JointTypeEnum.Cone),
		new("LeftArm", "LeftForeArm", 0.05f, 2.5f, PhysicalBone3D.JointTypeEnum.Cone),
		new("LeftForeArm", "LeftHand", 0.045f, 1.8f, PhysicalBone3D.JointTypeEnum.Hinge),
		new("RightArm", "RightForeArm", 0.05f, 2.5f, PhysicalBone3D.JointTypeEnum.Cone),
		new("RightForeArm", "RightHand", 0.045f, 1.8f, PhysicalBone3D.JointTypeEnum.Hinge),
		new("LeftUpLeg", "LeftLeg", 0.075f, 8f, PhysicalBone3D.JointTypeEnum.Cone),
		new("LeftLeg", "LeftFoot", 0.06f, 4f, PhysicalBone3D.JointTypeEnum.Hinge),
		new("RightUpLeg", "RightLeg", 0.075f, 8f, PhysicalBone3D.JointTypeEnum.Cone),
		new("RightLeg", "RightFoot", 0.06f, 4f, PhysicalBone3D.JointTypeEnum.Hinge),
	};

	private void BuildRagdoll()
	{
		_sim = new PhysicalBoneSimulator3D { Name = "Ragdoll" };
		Skeleton.AddChild(_sim);
		foreach (var rb in RagBones)
		{
			int b = BoneIdx(rb.Bone);
			if (b < 0) continue;
			int e = BoneIdx(rb.End);
			var boneRest = Skeleton.GetBoneGlobalRest(b);
			Vector3 localEnd = e >= 0
				? boneRest.AffineInverse() * Skeleton.GetBoneGlobalRest(e).Origin
				: new Vector3(0, 0.2f, 0);
			float len = localEnd.Length();
			if (len < 1e-5f) continue;
			float radius = rb.Radius;
			float half = len * 0.5f;

			var up = Vector3.Up;
			if (up.Cross(localEnd).IsZeroApprox()) up = Vector3.Back;
			var bodyXf = new Transform3D(Basis.LookingAt(localEnd, up), Vector3.Zero);
			bodyXf.Origin = bodyXf.Basis * new Vector3(0, 0, -half);

			var pb = new PhysicalBone3D
			{
				Name = "PB_" + rb.Bone,
				BodyOffset = bodyXf,
				JointOffset = new Transform3D(Basis.Identity, new Vector3(0, 0, half)),
				JointType = rb.Joint,
				Mass = rb.Mass,
				Friction = 0.8f,
				LinearDamp = 0.1f,
				AngularDamp = 0.8f,
				CollisionLayer = RagdollLayer,
				CollisionMask = 1u | (1u << 1) | (1u << 5),
			};
			var shape = new CollisionShape3D
			{
				Shape = new CapsuleShape3D { Radius = Mathf.Min(radius, half * 0.95f + radius * 0.2f), Height = Mathf.Max(len, radius * 2.05f) },
				Transform = new Transform3D(new Basis(new Vector3(1, 0, 0), new Vector3(0, 0, -1), new Vector3(0, 1, 0)), Vector3.Zero),
			};
			if (rb.Bone == "Head")
				shape.Shape = new SphereShape3D { Radius = radius * 1.05f };
			pb.AddChild(shape);
			pb.Set("bone_name", Skeleton.GetBoneName(b));
			_sim.AddChild(pb);
			_boneIds[pb] = b;
			if (rb.Joint == PhysicalBone3D.JointTypeEnum.Cone)
			{
				pb.Set("joint_constraints/swing_span", rb.Bone == "Head" ? 40f : 55f);
				pb.Set("joint_constraints/twist_span", 30f);
			}
			else if (rb.Joint == PhysicalBone3D.JointTypeEnum.Hinge)
			{
				pb.Set("joint_constraints/angular_limit_enabled", true);
				pb.Set("joint_constraints/angular_limit_upper", 5f);
				pb.Set("joint_constraints/angular_limit_lower", -120f);
			}
			_bones.Add(pb);
		}
		_sim.Active = false;
	}

	/// <summary>Liga o ragdoll e lança o corpo com a velocidade indicada (m/s, espaço global).</summary>
	public void StartRagdoll(Vector3 velocity, Vector3 spin = default)
	{
		if (IsRagdoll) return;
		if (ModelKey != AvatarModel)
		{
			FakeFall(velocity);
			return;
		}
		if (_sim == null) BuildRagdoll();
		IsRagdoll = true;
		foreach (var pb in _bones)
		{
			int b = _boneIds[pb];
			pb.GlobalTransform = (Skeleton.GlobalTransform * Skeleton.GetBoneGlobalPose(b) * pb.BodyOffset).Orthonormalized();
		}
		_sim.Active = true;
		_sim.Influence = 1f;
		_sim.PhysicalBonesStartSimulation();
		foreach (var pb in _bones)
		{
			var jitter = new Vector3((float)GD.RandRange(-0.6, 0.6), (float)GD.RandRange(0, 0.6), (float)GD.RandRange(-0.6, 0.6));
			pb.LinearVelocity = velocity + jitter;
			pb.AngularVelocity = spin;
		}
	}

	private Tween _fallTween;
	private Vector3 _fakeVel;

	/// <summary>Queda simplificada (modelos sem ragdoll): tomba o corpo na direção do impacto.</summary>
	private void FakeFall(Vector3 velocity)
	{
		IsRagdoll = true;
		_fakeVel = velocity;
		Anim.Play("sad_pose", 0.1f);
		var flat = new Vector3(velocity.X, 0, velocity.Z);
		var dirLocal = flat.LengthSquared() > 0.01f ? (GlobalBasis.Inverse() * flat).Normalized() : Vector3.Back;
		var axis = Vector3.Up.Cross(dirLocal).Normalized();
		_fallTween?.Kill();
		_fallTween = CreateTween();
		var target = new Basis(axis, Mathf.DegToRad(88)) * Basis.FromEuler(new Vector3(0, Mathf.Pi, 0));
		_fallTween.TweenProperty(Visual, "quaternion", target.GetRotationQuaternion(), 0.45f)
			.SetTrans(Tween.TransitionType.Quad).SetEase(Tween.EaseType.In);
		_fallTween.Parallel().TweenProperty(Visual, "position", dirLocal * 0.9f + new Vector3(0, 0.12f, 0), 0.45f);
	}

	public void StopRagdoll()
	{
		if (!IsRagdoll) return;
		if (_sim == null)
		{
			_fallTween?.Kill();
			Visual.Position = Vector3.Zero;
			Visual.RotationDegrees = new Vector3(0, 180, 0);
			IsRagdoll = false;
			_currentAnim = "";
			Play("idle", 0.1f);
			return;
		}
		_sim.PhysicalBonesStopSimulation();
		_sim.Active = false;
		IsRagdoll = false;
		_currentAnim = "";
		Play("idle", 0.1f);
	}

	/// <summary>Posição global do quadril (útil para levantar o personagem onde ele caiu).</summary>
	public Vector3 HipsGlobalPosition()
	{
		int b = BoneIdx("Hips");
		if (IsRagdoll && _sim == null)
			return GlobalPosition + GlobalBasis * Visual.Position;
		if (IsRagdoll)
			foreach (var pb in _bones)
				if (_boneIds[pb] == b) return pb.GlobalPosition;
		return Skeleton.GlobalTransform * Skeleton.GetBoneGlobalPose(b).Origin;
	}

	/// <summary>Direção para onde o tronco aponta (para saber se caiu de bruços ou de costas).</summary>
	public Vector3 RagdollForward()
	{
		foreach (var pb in _bones)
			if (pb.Name == "PB_Hips") return -pb.GlobalBasis.Z;
		return -GlobalBasis.Z;
	}

	public float RagdollSpeed()
	{
		float max = 0;
		foreach (var pb in _bones) max = Mathf.Max(max, pb.LinearVelocity.Length());
		return max;
	}
}
