using Godot;
using System.Collections.Generic;

namespace EntregadorBR;

public enum LightState { Green, Yellow, Red }

/// <summary>
/// Semáforo de um cruzamento. Alterna entre o eixo X e o eixo Z:
/// verde → amarelo → vermelho geral → (outro eixo) verde → amarelo → vermelho geral.
/// </summary>
public partial class TrafficLight : Node3D
{
	public const float GreenTime = 14f;
	public const float YellowTime = 3.5f;
	public const float AllRedTime = 2f;
	public static float Cycle => 2 * (GreenTime + YellowTime + AllRedTime);

	public Vector2I Node;
	private float _t;
	private readonly List<(int axis, MeshInstance3D[] lamps)> _heads = new();
	private readonly List<(int roadAxis, MeshInstance3D[] lamps)> _pedHeads = new();
	private LightState _shownX = (LightState)(-1), _shownZ = (LightState)(-1);

	private static StandardMaterial3D _redOn, _redOff, _yelOn, _yelOff, _grnOn, _grnOff, _pole, _box;

	public static readonly List<TrafficLight> All = new();
	private static readonly Dictionary<Vector2I, TrafficLight> ByNode = new();

	public static TrafficLight At(Vector2I n) => ByNode.GetValueOrDefault(n);

	public static void ClearRegistry()
	{
		All.Clear();
		ByNode.Clear();
	}

	public void Setup(Vector2I node, float offset)
	{
		Node = node;
		_t = offset % Cycle;
		All.Add(this);
		ByNode[node] = this;
	}

	/// <summary>Estado do semáforo para quem anda no eixo indicado (0 = X, 1 = Z).</summary>
	public LightState State(int axis)
	{
		float t = _t;
		float g = GreenTime, y = YellowTime, r = AllRedTime;
		// Fase A: eixo X verde.
		if (axis == 0)
		{
			if (t < g) return LightState.Green;
			if (t < g + y) return LightState.Yellow;
			return LightState.Red;
		}
		float half = g + y + r;
		if (t >= half && t < half + g) return LightState.Green;
		if (t >= half + g && t < half + g + y) return LightState.Yellow;
		return LightState.Red;
	}

	/// <summary>Tempo restante de verde para o eixo (0 se não estiver verde).</summary>
	public float GreenRemaining(int axis)
	{
		if (State(axis) != LightState.Green) return 0;
		float start = axis == 0 ? 0 : GreenTime + YellowTime + AllRedTime;
		return start + GreenTime - _t;
	}

	/// <summary>Pedestre pode atravessar uma rua cujos carros andam no eixo roadAxis?</summary>
	public bool PedestrianCanCross(int roadAxis)
	{
		// Atravessa enquanto os carros daquela rua estão no vermelho e o outro eixo tem verde suficiente.
		int other = 1 - roadAxis;
		return State(roadAxis) == LightState.Red && GreenRemaining(other) > 7f;
	}

	public override void _PhysicsProcess(double delta)
	{
		_t = (_t + (float)delta) % Cycle;
		var sx = State(0);
		var sz = State(1);
		if (sx != _shownX || sz != _shownZ)
		{
			_shownX = sx; _shownZ = sz;
			UpdateVisuals();
		}
	}

	private void UpdateVisuals()
	{
		foreach (var (axis, lamps) in _heads)
		{
			var s = axis == 0 ? _shownX : _shownZ;
			lamps[0].MaterialOverride = s == LightState.Red ? _redOn : _redOff;
			lamps[1].MaterialOverride = s == LightState.Yellow ? _yelOn : _yelOff;
			lamps[2].MaterialOverride = s == LightState.Green ? _grnOn : _grnOff;
		}
		foreach (var (roadAxis, lamps) in _pedHeads)
		{
			bool go = PedestrianCanCross(roadAxis);
			lamps[0].MaterialOverride = go ? _redOff : _redOn;
			lamps[1].MaterialOverride = go ? _grnOn : _grnOff;
		}
	}

	private static void EnsureMaterials()
	{
		if (_redOn != null) return;
		StandardMaterial3D Lamp(Color c, bool on) => new()
		{
			AlbedoColor = on ? c : c.Darkened(0.82f),
			EmissionEnabled = on,
			Emission = c,
			EmissionEnergyMultiplier = on ? 3.5f : 0f,
			Roughness = 0.3f,
		};
		_redOn = Lamp(new Color(1f, 0.12f, 0.08f), true); _redOff = Lamp(new Color(1f, 0.12f, 0.08f), false);
		_yelOn = Lamp(new Color(1f, 0.75f, 0.05f), true); _yelOff = Lamp(new Color(1f, 0.75f, 0.05f), false);
		_grnOn = Lamp(new Color(0.1f, 1f, 0.35f), true); _grnOff = Lamp(new Color(0.1f, 1f, 0.35f), false);
		_pole = new StandardMaterial3D { AlbedoColor = new Color(0.18f, 0.19f, 0.2f), Metallic = 0.6f, Roughness = 0.5f };
		_box = new StandardMaterial3D { AlbedoColor = new Color(0.08f, 0.08f, 0.09f), Roughness = 0.6f };
	}

	/// <summary>
	/// Cria um poste com braço sobre a via, com a lente voltada para quem chega na direção d.
	/// </summary>
	public void AddPole(int approachDir)
	{
		EnsureMaterials();
		var f = RoadNetwork.Dir(approachDir);
		var right = RoadNetwork.RightOf(f);
		var center = RoadNetwork.NodePos(Node.X, Node.Y);
		float h = GameData.HalfRoad;
		// Esquina à direita, antes do cruzamento.
		var basePos = center - f * (h + 1.2f) + right * (h + 0.8f);

		var pole = new Node3D { Name = "Pole" };
		AddChild(pole);
		pole.GlobalPosition = basePos;
		pole.Basis = Basis.LookingAt(-f, Vector3.Up); // -Z do poste aponta para os carros que chegam

		var shaft = new MeshInstance3D
		{
			Mesh = new CylinderMesh { TopRadius = 0.09f, BottomRadius = 0.11f, Height = 5.6f, RadialSegments = 10 },
			MaterialOverride = _pole,
			Position = new Vector3(0, 2.8f, 0),
		};
		pole.AddChild(shaft);
		// Braço horizontal sobre a faixa (para a esquerda do poste, em direção ao meio da via).
		var arm = new MeshInstance3D
		{
			Mesh = new BoxMesh { Size = new Vector3(3.2f, 0.12f, 0.12f) },
			MaterialOverride = _pole,
			Position = new Vector3(1.6f, 5.45f, 0),
		};
		pole.AddChild(arm);
		var head = BuildHead(new Vector3(3.0f, 4.75f, 0));
		pole.AddChild(head.node);
		_heads.Add((RoadNetwork.Axis(approachDir), head.lamps));
		// Repetidor no próprio poste (altura dos olhos).
		var low = BuildHead(new Vector3(0, 2.9f, -0.18f), 0.75f);
		pole.AddChild(low.node);
		_heads.Add((RoadNetwork.Axis(approachDir), low.lamps));

		// Semáforo de pedestres, voltado para quem atravessa a rua perpendicular.
		var ped = BuildPedHead();
		pole.AddChild(ped.node);
		ped.node.Position = new Vector3(0, 2.3f, 0.15f);
		ped.node.RotationDegrees = new Vector3(0, -90, 0);
		_pedHeads.Add((RoadNetwork.Axis(approachDir), ped.lamps));
		UpdateVisuals();
	}

	private static (Node3D node, MeshInstance3D[] lamps) BuildHead(Vector3 pos, float scale = 1f)
	{
		var n = new Node3D { Position = pos, Scale = Vector3.One * scale };
		n.AddChild(new MeshInstance3D { Mesh = new BoxMesh { Size = new Vector3(0.42f, 1.2f, 0.32f) }, MaterialOverride = _box });
		var lamps = new MeshInstance3D[3];
		for (int k = 0; k < 3; k++)
		{
			lamps[k] = new MeshInstance3D
			{
				Mesh = new SphereMesh { Radius = 0.13f, Height = 0.26f, RadialSegments = 12, Rings = 6 },
				Position = new Vector3(0, 0.36f - k * 0.36f, -0.12f),
				Scale = new Vector3(1, 1, 0.5f),
			};
			n.AddChild(lamps[k]);
			// Pala (aba) sobre cada lente.
			n.AddChild(new MeshInstance3D
			{
				Mesh = new BoxMesh { Size = new Vector3(0.34f, 0.03f, 0.2f) },
				MaterialOverride = _box,
				Position = new Vector3(0, 0.36f - k * 0.36f + 0.15f, -0.24f),
			});
		}
		return (n, lamps);
	}

	private static (Node3D node, MeshInstance3D[] lamps) BuildPedHead()
	{
		var n = new Node3D();
		n.AddChild(new MeshInstance3D { Mesh = new BoxMesh { Size = new Vector3(0.3f, 0.6f, 0.22f) }, MaterialOverride = _box });
		var lamps = new MeshInstance3D[2];
		for (int k = 0; k < 2; k++)
		{
			lamps[k] = new MeshInstance3D
			{
				Mesh = new BoxMesh { Size = new Vector3(0.2f, 0.2f, 0.04f) },
				Position = new Vector3(0, 0.14f - k * 0.28f, -0.11f),
			};
			n.AddChild(lamps[k]);
		}
		return (n, lamps);
	}
}
