using Godot;
using System.Collections.Generic;

namespace EntregadorBR;

/// <summary>
/// Converte as animações do Xbot (esqueleto Mixamo com rotações de repouso zeradas)
/// para outro esqueleto humanoide com nomes compatíveis (Ready Player Me, Mixamo...).
///
/// Como os esqueletos têm poses de repouso diferentes (pose "T" x pose "A"), primeiro
/// calculamos uma pose T do esqueleto alvo alinhando a direção de cada osso com a
/// do Xbot; depois cada rotação é convertida com:
///   Lt = G'p⁻¹ · Gs_p · Ls · Gs_b⁻¹ · G'b
/// onde G' é a rotação global do alvo na pose T e Gs a rotação global de repouso da origem.
/// </summary>
public static class AnimRetargeter
{
	public const string SourcePath = "res://assets/characters/anims_xbot.glb";
	private static readonly Dictionary<string, AnimationLibrary> Cache = new();

	private static readonly Dictionary<string, string> PreferredChild = new()
	{
		["Hips"] = "Spine", ["Spine"] = "Spine1", ["Spine1"] = "Spine2", ["Spine2"] = "Neck",
		["Neck"] = "Head", ["Head"] = "HeadTop_End",
		["LeftHand"] = "LeftHandMiddle1", ["RightHand"] = "RightHandMiddle1",
		["LeftFoot"] = "LeftToeBase", ["RightFoot"] = "RightToeBase",
	};

	private sealed class Rig
	{
		public Skeleton3D Skel;
		public Transform3D SkelToModel;       // transformação do nó Skeleton3D até a raiz do modelo
		public Quaternion SkelRot;
		public Dictionary<string, int> ByName = new();
		public Quaternion[] GlobalRest;       // rotação global de repouso (espaço do modelo)
		public Vector3[] GlobalPos;           // posição global de repouso (espaço do modelo)
	}

	public static string Canon(string bone)
	{
		if (bone.StartsWith("mixamorig_")) return bone.Substring(10);
		if (bone.StartsWith("mixamorig:")) return bone.Substring(10);
		return bone;
	}

	private static Rig BuildRig(Node modelRoot, Skeleton3D skel)
	{
		var rig = new Rig { Skel = skel };
		Transform3D xf = Transform3D.Identity;
		Node n = skel;
		while (n != null && n != modelRoot)
		{
			if (n is Node3D n3) xf = n3.Transform * xf;
			n = n.GetParent();
		}
		rig.SkelToModel = xf;
		rig.SkelRot = xf.Basis.Orthonormalized().GetRotationQuaternion();
		int count = skel.GetBoneCount();
		rig.GlobalRest = new Quaternion[count];
		rig.GlobalPos = new Vector3[count];
		for (int i = 0; i < count; i++)
		{
			rig.ByName[Canon(skel.GetBoneName(i))] = i;
			var g = skel.GetBoneGlobalRest(i);
			rig.GlobalRest[i] = (rig.SkelRot * g.Basis.Orthonormalized().GetRotationQuaternion()).Normalized();
			rig.GlobalPos[i] = xf * g.Origin;
		}
		return rig;
	}

	private static int MainChild(Skeleton3D skel, int bone)
	{
		var children = skel.GetBoneChildren(bone);
		if (children.Length == 0) return -1;
		if (children.Length == 1) return children[0];
		string name = Canon(skel.GetBoneName(bone));
		if (PreferredChild.TryGetValue(name, out var pref))
			foreach (int c in children)
				if (Canon(skel.GetBoneName(c)) == pref) return c;
		return children[0];
	}

	public static Skeleton3D FindSkeleton(Node n)
	{
		if (n is Skeleton3D s) return s;
		foreach (var c in n.GetChildren())
		{
			var r = FindSkeleton(c);
			if (r != null) return r;
		}
		return null;
	}

	/// <summary>
	/// Gera (ou devolve do cache) uma biblioteca de animações para o modelo indicado.
	/// cacheKey identifica o tipo de modelo; modelRoot é uma instância dele (em qualquer lugar).
	/// </summary>
	public static AnimationLibrary GetLibrary(string cacheKey, Node modelRoot)
	{
		if (Cache.TryGetValue(cacheKey, out var lib)) return lib;

		var srcScene = GD.Load<PackedScene>(SourcePath).Instantiate();
		var srcSkel = FindSkeleton(srcScene);
		var src = BuildRig(srcScene, srcSkel);
		var dstSkel = FindSkeleton(modelRoot);
		var dst = BuildRig(modelRoot, dstSkel);

		// 1) Pose T do alvo (G') alinhando direções dos ossos com a origem.
		int n = dstSkel.GetBoneCount();
		var gPrime = new Quaternion[n];
		var order = new List<int>();
		for (int i = 0; i < n; i++) order.Add(i);
		order.Sort((a, b) => Depth(dstSkel, a).CompareTo(Depth(dstSkel, b)));
		foreach (int b in order)
		{
			int p = dstSkel.GetBoneParent(b);
			var parentRot = p < 0 ? dst.SkelRot : gPrime[p];
			var localRest = dstSkel.GetBoneRest(b).Basis.Orthonormalized().GetRotationQuaternion();
			var g = (parentRot * localRest).Normalized();
			int c = MainChild(dstSkel, b);
			string bName = Canon(dstSkel.GetBoneName(b));
			if (c >= 0 && src.ByName.TryGetValue(bName, out int sb))
			{
				string cName = Canon(dstSkel.GetBoneName(c));
				if (src.ByName.TryGetValue(cName, out int sc))
				{
					var localOffset = dstSkel.GetBoneRest(c).Origin;
					var dCur = (g * localOffset).Normalized();
					var dSrc = (src.GlobalPos[sc] - src.GlobalPos[sb]).Normalized();
					if (dCur.LengthSquared() > 0.5f && dSrc.LengthSquared() > 0.5f && dCur.Dot(dSrc) < 0.9999f)
						g = (ShortestArc(dCur, dSrc) * g).Normalized();
				}
			}
			gPrime[b] = g;
		}

		// Escala da altura do quadril.
		int srcHips = src.ByName.GetValueOrDefault("Hips", 0);
		int dstHips = dst.ByName.GetValueOrDefault("Hips", 0);
		float k = dst.GlobalPos[dstHips].Y / Mathf.Max(src.GlobalPos[srcHips].Y, 0.001f);

		lib = new AnimationLibrary();
		var srcPlayer = srcScene.GetNodeOrNull<AnimationPlayer>("AnimationPlayer");
		string dstSkelPath = modelRoot.GetPathTo(dstSkel).ToString();
		var ctx = new Ctx { Src = src, Dst = dst, GPrime = gPrime, K = k, SrcHips = srcHips, DstHips = dstHips, DstSkelPath = dstSkelPath };

		if (srcPlayer != null)
		{
			foreach (string animName in srcPlayer.GetAnimationList())
			{
				var a = srcPlayer.GetAnimation(animName);
				var conv = Convert(a, ctx);
				conv.LoopMode = animName is "idle" or "walk" or "run" ? Animation.LoopModeEnum.Linear : Animation.LoopModeEnum.None;
				lib.AddAnimation(animName, conv);
			}
		}
		lib.AddAnimation("ride", BuildPose(ctx, RidePose()));
		lib.AddAnimation("ride_stop", BuildPose(ctx, RideStopPose()));
		lib.AddAnimation("sit", BuildPose(ctx, SitPose()));

		srcScene.Free();
		Cache[cacheKey] = lib;
		return lib;
	}

	private sealed class Ctx
	{
		public Rig Src, Dst;
		public Quaternion[] GPrime;
		public float K;
		public int SrcHips, DstHips;
		public string DstSkelPath;
	}

	private static int Depth(Skeleton3D s, int b)
	{
		int d = 0;
		while ((b = s.GetBoneParent(b)) >= 0) d++;
		return d;
	}

	private static Quaternion ShortestArc(Vector3 from, Vector3 to)
	{
		var axis = from.Cross(to);
		float dot = from.Dot(to);
		if (axis.LengthSquared() < 1e-8f)
		{
			if (dot > 0) return Quaternion.Identity;
			var ortho = Mathf.Abs(from.X) < 0.9f ? Vector3.Right : Vector3.Up;
			return new Quaternion(from.Cross(ortho).Normalized(), Mathf.Pi);
		}
		return new Quaternion(axis.Normalized(), Mathf.Acos(Mathf.Clamp(dot, -1f, 1f)));
	}

	/// <summary>Converte a rotação local de um osso da origem para o alvo.</summary>
	private static Quaternion ConvertRot(Ctx c, int srcBone, int dstBone, Quaternion ls)
	{
		var srcSkel = c.Src.Skel;
		var dstSkel = c.Dst.Skel;
		int sp = srcSkel.GetBoneParent(srcBone);
		int dp = dstSkel.GetBoneParent(dstBone);
		var gsP = sp < 0 ? c.Src.SkelRot : c.Src.GlobalRest[sp];
		var gpP = dp < 0 ? c.Dst.SkelRot : c.GPrime[dp];
		var gsB = c.Src.GlobalRest[srcBone];
		var gpB = c.GPrime[dstBone];
		return (gpP.Inverse() * gsP * ls * gsB.Inverse() * gpB).Normalized();
	}

	private static Animation Convert(Animation a, Ctx c)
	{
		var outA = new Animation { Length = a.Length };
		var srcSkel = c.Src.Skel;
		for (int t = 0; t < a.GetTrackCount(); t++)
		{
			var path = a.TrackGetPath(t);
			if (path.GetSubNameCount() == 0) continue;
			string srcBoneName = path.GetSubName(0);
			int sb = srcSkel.FindBone(srcBoneName);
			if (sb < 0) continue;
			string canon = Canon(srcBoneName);
			if (!c.Dst.ByName.TryGetValue(canon, out int db)) continue;
			string dstPath = c.DstSkelPath + ":" + c.Dst.Skel.GetBoneName(db);
			var type = a.TrackGetType(t);
			if (type == Animation.TrackType.Rotation3D)
			{
				int nt = outA.AddTrack(Animation.TrackType.Rotation3D);
				outA.TrackSetPath(nt, dstPath);
				int keys = a.TrackGetKeyCount(t);
				for (int k = 0; k < keys; k++)
				{
					var q = a.TrackGetKeyValue(t, k).AsQuaternion();
					outA.RotationTrackInsertKey(nt, a.TrackGetKeyTime(t, k), ConvertRot(c, sb, db, q));
				}
			}
			else if (type == Animation.TrackType.Position3D && canon == "Hips")
			{
				int nt = outA.AddTrack(Animation.TrackType.Position3D);
				outA.TrackSetPath(nt, dstPath);
				var srcRestModel = c.Src.GlobalPos[c.SrcHips];
				var dstRestModel = c.Dst.GlobalPos[c.DstHips];
				var invDst = c.Dst.SkelToModel.AffineInverse();
				int keys = a.TrackGetKeyCount(t);
				for (int k = 0; k < keys; k++)
				{
					var p = a.TrackGetKeyValue(t, k).AsVector3();
					var model = c.Src.SkelToModel * p;
					var delta = (model - srcRestModel) * c.K;
					delta.Z = 0; // sem deslocamento para frente (movimento vem do controlador)
					var dstModel = dstRestModel + delta;
					// Converte para o espaço do pai do quadril (esqueleto) do alvo.
					outA.PositionTrackInsertKey(nt, a.TrackGetKeyTime(t, k), invDst * dstModel);
				}
			}
		}
		return outA;
	}

	/// <summary>Cria uma animação de pose estática a partir de rotações no referencial do Xbot (pose T = identidade).</summary>
	private static Animation BuildPose(Ctx c, Dictionary<string, Quaternion> pose)
	{
		var a = new Animation { Length = 0.5f, LoopMode = Animation.LoopModeEnum.Linear };
		foreach (var (bone, ls) in pose)
		{
			if (!c.Src.ByName.TryGetValue(bone, out int sb) || !c.Dst.ByName.TryGetValue(bone, out int db)) continue;
			// Converte a rotação "delta em pose T" para rotação local da origem.
			var srcLocalRest = c.Src.Skel.GetBoneRest(sb).Basis.Orthonormalized().GetRotationQuaternion();
			var q = ConvertRot(c, sb, db, srcLocalRest * ls);
			int t = a.AddTrack(Animation.TrackType.Rotation3D);
			a.TrackSetPath(t, c.DstSkelPath + ":" + c.Dst.Skel.GetBoneName(db));
			a.RotationTrackInsertKey(t, 0, q);
		}
		return a;
	}

	private static Quaternion Rx(float deg) => new(Vector3.Right, Mathf.DegToRad(deg));
	private static Quaternion Ry(float deg) => new(Vector3.Up, Mathf.DegToRad(deg));
	private static Quaternion Rz(float deg) => new(Vector3.Back, Mathf.DegToRad(deg));
	private static Quaternion Dir(Vector3 from, Vector3 to) => ShortestArc(from.Normalized(), to.Normalized());

	// Referencial do Xbot: personagem olhando para +Z, esquerda = +X, cima = +Y.
	private static Dictionary<string, Quaternion> RidePose() => new()
	{
		["Spine"] = Rx(14), ["Spine1"] = Rx(8), ["Spine2"] = Rx(6),
		["Neck"] = Rx(-10), ["Head"] = Rx(-14),
		["LeftUpLeg"] = Ry(8) * Rx(-64), ["RightUpLeg"] = Ry(-8) * Rx(-64),
		["LeftLeg"] = Rx(84), ["RightLeg"] = Rx(84),
		["LeftFoot"] = Rx(-15), ["RightFoot"] = Rx(-15),
		["LeftShoulder"] = Quaternion.Identity, ["RightShoulder"] = Quaternion.Identity,
		["LeftArm"] = Dir(new Vector3(1, 0, 0), new Vector3(0.28f, -0.55f, 0.79f)),
		["RightArm"] = Dir(new Vector3(-1, 0, 0), new Vector3(-0.28f, -0.55f, 0.79f)),
		["LeftForeArm"] = Ry(-18), ["RightForeArm"] = Ry(18),
	};

	private static Dictionary<string, Quaternion> RideStopPose()
	{
		var p = RidePose();
		// Pé esquerdo no chão ao parar.
		p["LeftUpLeg"] = Rz(16) * Rx(-20);
		p["LeftLeg"] = Rx(30);
		return p;
	}

	private static Dictionary<string, Quaternion> SitPose() => new()
	{
		["LeftUpLeg"] = Rx(-88), ["RightUpLeg"] = Rx(-88),
		["LeftLeg"] = Rx(88), ["RightLeg"] = Rx(88),
		["LeftArm"] = Dir(new Vector3(1, 0, 0), new Vector3(0.2f, -0.95f, 0.2f)),
		["RightArm"] = Dir(new Vector3(-1, 0, 0), new Vector3(-0.2f, -0.95f, 0.2f)),
	};
}
