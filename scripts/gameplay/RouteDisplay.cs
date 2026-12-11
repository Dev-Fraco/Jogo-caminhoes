using Godot;
using System.Collections.Generic;

namespace EntregadorBR;

/// <summary>Desenha a rota no asfalto (setas luminosas) e um marcador no destino.</summary>
public partial class RouteDisplay : Node3D
{
	private MultiMeshInstance3D _arrows;
	private Node3D _beacon;
	private Label3D _beaconLabel;
	private StandardMaterial3D _beamMat;
	private int _shownVersion = -1;
	private float _anim;

	public override void _Ready()
	{
		var arrowMesh = new PrismMesh { Size = new Vector3(0.9f, 1.1f, 0.05f) };
		_arrows = new MultiMeshInstance3D
		{
			Multimesh = new MultiMesh { TransformFormat = MultiMesh.TransformFormatEnum.Transform3D, Mesh = arrowMesh },
			MaterialOverride = new StandardMaterial3D
			{
				AlbedoColor = new Color(0.1f, 0.85f, 1f, 0.85f),
				Transparency = BaseMaterial3D.TransparencyEnum.Alpha,
				ShadingMode = BaseMaterial3D.ShadingModeEnum.Unshaded,
				NoDepthTest = false,
			},
			CastShadow = GeometryInstance3D.ShadowCastingSetting.Off,
		};
		AddChild(_arrows);

		_beacon = new Node3D { Visible = false };
		AddChild(_beacon);
		_beamMat = new StandardMaterial3D
		{
			AlbedoColor = new Color(1f, 0.75f, 0.1f, 0.35f),
			Transparency = BaseMaterial3D.TransparencyEnum.Alpha,
			ShadingMode = BaseMaterial3D.ShadingModeEnum.Unshaded,
			CullMode = BaseMaterial3D.CullModeEnum.Disabled,
		};
		_beacon.AddChild(new MeshInstance3D
		{
			Mesh = new CylinderMesh { TopRadius = 0.6f, BottomRadius = 1.4f, Height = 40f, RadialSegments = 16, CapTop = false, CapBottom = false },
			MaterialOverride = _beamMat,
			Position = new Vector3(0, 20f, 0),
			CastShadow = GeometryInstance3D.ShadowCastingSetting.Off,
		});
		_beacon.AddChild(new MeshInstance3D
		{
			Mesh = new TorusMesh { InnerRadius = DeliveryManager.ArriveRadius - 0.4f, OuterRadius = DeliveryManager.ArriveRadius, Rings = 32, RingSegments = 6 },
			MaterialOverride = new StandardMaterial3D
			{
				AlbedoColor = new Color(1f, 0.75f, 0.1f),
				ShadingMode = BaseMaterial3D.ShadingModeEnum.Unshaded,
			},
			Scale = new Vector3(1, 0.04f, 1),
			Position = new Vector3(0, 0.05f, 0),
			CastShadow = GeometryInstance3D.ShadowCastingSetting.Off,
		});
		_beaconLabel = new Label3D
		{
			FontSize = 64, PixelSize = 0.02f, Billboard = BaseMaterial3D.BillboardModeEnum.Enabled,
			OutlineSize = 12, Position = new Vector3(0, 6f, 0), NoDepthTest = true,
		};
		_beacon.AddChild(_beaconLabel);
	}

	public override void _Process(double delta)
	{
		var dm = DeliveryManager.Instance;
		if (dm == null) return;
		_anim += (float)delta;
		if (dm.RouteVersion != _shownVersion)
		{
			_shownVersion = dm.RouteVersion;
			Rebuild(dm.Route);
			var goal = dm.CurrentGoal;
			_beacon.Visible = dm.Target.HasValue && goal != null;
			if (_beacon.Visible)
			{
				_beacon.GlobalPosition = dm.Target.Value;
				bool pickup = dm.Stage is DeliveryStage.ToRestaurant or DeliveryStage.PickingUp;
				_beaconLabel.Text = pickup ? $"RETIRAR\n{goal.Name}" : $"ENTREGAR\n{goal.Name}";
				var c = pickup ? new Color(1f, 0.75f, 0.1f) : new Color(0.2f, 1f, 0.45f);
				_beamMat.AlbedoColor = new Color(c, 0.35f);
				_beaconLabel.Modulate = c;
			}
		}
		if (_beacon.Visible)
			_beacon.GetChild<MeshInstance3D>(1).Scale = new Vector3(1 + 0.05f * Mathf.Sin(_anim * 4), 0.04f, 1 + 0.05f * Mathf.Sin(_anim * 4));
	}

	private void Rebuild(List<Vector3> route)
	{
		var xfs = new List<Transform3D>();
		const float spacing = 4f;
		float carry = 2f;
		for (int k = 1; k < route.Count; k++)
		{
			var a = route[k - 1];
			var b = route[k];
			var seg = b - a;
			float len = seg.Length();
			if (len < 0.01f) continue;
			var dir = seg / len;
			// Seta deitada no chão apontando no sentido da rota.
			var basis = Basis.LookingAt(Vector3.Down, dir) ;
			for (float t = carry; t < len; t += spacing)
			{
				var p = a + dir * t;
				float y = OnSidewalk(p) ? GameData.CurbHeight + 0.04f : 0.04f;
				xfs.Add(new Transform3D(basis, new Vector3(p.X, y, p.Z)));
			}
			carry = Mathf.PosMod(carry - len, spacing);
		}
		var mm = _arrows.Multimesh;
		mm.InstanceCount = xfs.Count;
		for (int k = 0; k < xfs.Count; k++) mm.SetInstanceTransform(k, xfs[k]);
	}

	private static bool OnSidewalk(Vector3 p)
	{
		float P = GameData.BlockPitch;
		float h = GameData.HalfRoad;
		float mx = Mathf.PosMod(p.X + h, P);
		float mz = Mathf.PosMod(p.Z + h, P);
		return !(mx < GameData.RoadWidth || mz < GameData.RoadWidth);
	}
}
