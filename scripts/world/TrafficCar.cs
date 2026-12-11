using Godot;
using System.Collections.Generic;

namespace EntregadorBR;

/// <summary>
/// Carro controlado pela IA. Segue a faixa da direita, respeita semáforos,
/// mantém distância de quem está à frente (carros, pedestres e o jogador) e escolhe
/// aleatoriamente seguir reto ou virar em cada cruzamento.
/// </summary>
public partial class TrafficCar : AnimatableBody3D
{
	public static readonly List<TrafficCar> All = new();

	public const float Length = 4.3f;
	public const float Width = 1.85f;

	private static readonly string[] Models =
	{
		"res://assets/city/car_sedan.gltf", "res://assets/city/car_hatchback.gltf",
		"res://assets/city/car_stationwagon.gltf", "res://assets/city/car_taxi.gltf",
	};
	private static readonly Color[] Paints =
	{
		new(0.85f, 0.85f, 0.87f), new(0.1f, 0.1f, 0.12f), new(0.55f, 0.56f, 0.6f), new(0.6f, 0.08f, 0.08f),
		new(0.1f, 0.2f, 0.45f), new(0.9f, 0.9f, 0.92f), new(0.3f, 0.32f, 0.35f),
	};

	public bool IsPolice;
	public float Speed { get; private set; }
	public Vector3 Forward => -GlobalBasis.Z;

	private Vector2I _from;      // cruzamento de origem do trecho
	private int _dir;            // direção atual
	private int _nextDir;
	private bool _inTurn;
	private readonly List<Vector3> _pts = new();
	private readonly List<float> _cum = new();
	private float _s;
	private float _maxSpeed;
	private float _stuckTime;
	private float _ignoreObstacles;
	private MeshInstance3D _barRed, _barBlue;
	private float _sirenTime;
	private RandomNumberGenerator _rng;

	public static TrafficCar Create(bool police, RandomNumberGenerator rng)
	{
		var car = new TrafficCar { IsPolice = police, Name = police ? "Viatura" : "Carro", _rng = rng };
		car.SyncToPhysics = false;
		car.CollisionLayer = 1u << 1;
		car.CollisionMask = 0;
		string path = police ? "res://assets/city/car_police.gltf" : Models[rng.RandiRange(0, Models.Length - 1)];
		// Os carros do KayKit olham para +Z: gira 180° para olhar para -Z.
		var model = ModelUtil.InstanceFitted(path, Length, 180);
		car.AddChild(model);
		if (!police && !path.Contains("taxi"))
		{
			var paint = Paints[rng.RandiRange(0, Paints.Length - 1)];
			foreach (var mi in ModelUtil.Meshes(model))
				mi.MaterialOverride = new StandardMaterial3D
				{
					AlbedoTexture = (mi.GetActiveMaterial(0) as BaseMaterial3D)?.AlbedoTexture,
					AlbedoColor = paint.Lerp(Colors.White, 0.35f),
					Roughness = 0.35f,
					Metallic = 0.25f,
				};
		}
		car.AddChild(new CollisionShape3D
		{
			Shape = new BoxShape3D { Size = new Vector3(Width, 1.45f, Length) },
			Position = new Vector3(0, 0.78f, 0),
		});
		if (police) car.BuildSirens();
		car._maxSpeed = police ? rng.RandfRange(11f, 13f) : rng.RandfRange(9f, 12.5f);
		return car;
	}

	private void BuildSirens()
	{
		var mk = (Color c, float x) =>
		{
			var m = new MeshInstance3D
			{
				Mesh = new BoxMesh { Size = new Vector3(0.45f, 0.12f, 0.25f) },
				Position = new Vector3(x, 1.95f, 0.1f),
				MaterialOverride = new StandardMaterial3D { AlbedoColor = c.Darkened(0.5f), EmissionEnabled = true, Emission = c, EmissionEnergyMultiplier = 0f },
			};
			AddChild(m);
			return m;
		};
		_barRed = mk(new Color(1, 0.1f, 0.1f), -0.25f);
		_barBlue = mk(new Color(0.1f, 0.3f, 1f), 0.25f);
	}

	/// <summary>Liga a sirene por alguns segundos (quando a polícia flagra uma infração).</summary>
	public void Alert(float seconds = 8f) => _sirenTime = seconds;

	public override void _EnterTree() => All.Add(this);
	public override void _ExitTree() => All.Remove(this);

	/// <summary>Posiciona o carro no início de um trecho, saindo do cruzamento "from" na direção "dir".</summary>
	public void PlaceOnSegment(Vector2I from, int dir, float t)
	{
		_from = from;
		_dir = dir;
		BuildSegmentLeg();
		_s = Mathf.Clamp(t, 0, 1) * _cum[^1];
		Speed = _maxSpeed * 0.6f;
		ApplyPose();
	}

	private static Vector3 LanePoint(Vector2I node, int dir, float along)
	{
		var f = RoadNetwork.Dir(dir);
		return RoadNetwork.NodePos(node.X, node.Y) + f * along + RoadNetwork.RightOf(f) * GameData.LaneOffset;
	}

	private void SetPoints(IEnumerable<Vector3> pts)
	{
		_pts.Clear(); _cum.Clear();
		foreach (var p in pts) _pts.Add(p);
		_cum.Add(0);
		for (int k = 1; k < _pts.Count; k++) _cum.Add(_cum[k - 1] + _pts[k - 1].DistanceTo(_pts[k]));
		_s = 0;
	}

	private void BuildSegmentLeg()
	{
		_inTurn = false;
		var to = RoadNetwork.Step(_from, _dir);
		float stop = GameData.StopLineDist;
		var start = LanePoint(_from, _dir, stop);
		var end = RoadNetwork.NodePos(to.X, to.Y) - RoadNetwork.Dir(_dir) * stop + RoadNetwork.RightOf(RoadNetwork.Dir(_dir)) * GameData.LaneOffset;
		SetPoints(new[] { start, end });
		_nextDir = ChooseNext(to);
	}

	private int ChooseNext(Vector2I node)
	{
		var options = new List<(int d, float w)>();
		for (int d = 0; d < 4; d++)
		{
			if (d == RoadNetwork.Opposite(_dir) || !RoadNetwork.HasRoad(node, d)) continue;
			options.Add((d, d == _dir ? 0.55f : 0.3f));
		}
		if (options.Count == 0) return RoadNetwork.Opposite(_dir);
		float total = 0;
		foreach (var o in options) total += o.w;
		float r = _rng.Randf() * total;
		foreach (var o in options)
		{
			r -= o.w;
			if (r <= 0) return o.d;
		}
		return options[^1].d;
	}

	private void BuildTurnLeg()
	{
		_inTurn = true;
		var node = RoadNetwork.Step(_from, _dir);
		float stop = GameData.StopLineDist;
		var c = RoadNetwork.NodePos(node.X, node.Y);
		var f1 = RoadNetwork.Dir(_dir);
		var f2 = RoadNetwork.Dir(_nextDir);
		var r1 = RoadNetwork.RightOf(f1);
		var r2 = RoadNetwork.RightOf(f2);
		var p0 = c - f1 * stop + r1 * GameData.LaneOffset;
		var p2 = c + f2 * stop + r2 * GameData.LaneOffset;
		var pts = new List<Vector3>();
		if (_nextDir == _dir)
		{
			pts.Add(p0); pts.Add(p2);
		}
		else if (_nextDir == RoadNetwork.Opposite(_dir))
		{
			// Retorno (só acontece em beco sem saída).
			var mid = c + r1 * 0.0f;
			pts.Add(p0); pts.Add(mid); pts.Add(p2);
		}
		else
		{
			var ctrl = c + r1 * GameData.LaneOffset + r2 * GameData.LaneOffset;
			const int steps = 10;
			for (int k = 0; k <= steps; k++)
			{
				float t = k / (float)steps;
				pts.Add((1 - t) * (1 - t) * p0 + 2 * (1 - t) * t * ctrl + t * t * p2);
			}
		}
		SetPoints(pts);
		_from = node;
		_dir = _nextDir;
	}

	private Vector3 Sample(float s, out Vector3 tangent)
	{
		int k = 1;
		while (k < _cum.Count - 1 && _cum[k] < s) k++;
		float segLen = _cum[k] - _cum[k - 1];
		float t = segLen > 0.0001f ? (s - _cum[k - 1]) / segLen : 0;
		tangent = (_pts[k] - _pts[k - 1]).Normalized();
		return _pts[k - 1].Lerp(_pts[k], Mathf.Clamp(t, 0, 1));
	}

	private void ApplyPose()
	{
		var pos = Sample(_s, out var tan);
		// Olha um pouco à frente para suavizar curvas.
		Sample(Mathf.Min(_s + 1.5f, _cum[^1]), out var tanAhead);
		var look = (tan + tanAhead).Normalized();
		if (look.LengthSquared() < 0.01f) look = tan;
		GlobalTransform = new Transform3D(Basis.LookingAt(look, Vector3.Up), pos);
	}

	public override void _PhysicsProcess(double delta)
	{
		float dt = (float)delta;
		if (_pts.Count < 2) return;
		float remaining = _cum[^1] - _s;
		float desired = _inTurn ? 6.5f : _maxSpeed;

		// Semáforo: só vale antes de entrar no cruzamento.
		bool waitingLight = false;
		if (!_inTurn)
		{
			var node = RoadNetwork.Step(_from, _dir);
			var light = TrafficLight.At(node);
			if (light != null)
			{
				var st = light.State(RoadNetwork.Axis(_dir));
				if (st != LightState.Green)
				{
					float canStop = Mathf.Sqrt(2f * 7.5f * Mathf.Max(remaining, 0));
					bool commit = st == LightState.Yellow && Speed > canStop + 0.5f;
					if (!commit)
					{
						desired = Mathf.Min(desired, Mathf.Sqrt(2f * 4.5f * Mathf.Max(remaining - 0.3f, 0)));
						waitingLight = remaining < 1.0f;
					}
				}
			}
			if (remaining < 25f && _nextDir != _dir) desired = Mathf.Min(desired, 8f);
		}

		// Obstáculos à frente.
		float obstacleLimit = ObstacleSpeedLimit(out bool blocked);
		desired = Mathf.Min(desired, obstacleLimit);

		// Acelera / freia.
		if (desired > Speed) Speed = Mathf.Min(desired, Speed + 2.6f * dt);
		else Speed = Mathf.Max(desired, Speed - (desired < Speed - 3 ? 9f : 6f) * dt);
		if (Speed < 0.05f) Speed = 0;

		// Evita travamentos (ex.: dois carros se esperando no cruzamento).
		if (Speed < 0.1f && blocked && !waitingLight) _stuckTime += dt; else _stuckTime = 0;
		if (_stuckTime > 7f) { _ignoreObstacles = 1.5f; _stuckTime = 0; }
		if (_ignoreObstacles > 0) _ignoreObstacles -= dt;

		_s += Speed * dt;
		if (_s >= _cum[^1])
		{
			float over = _s - _cum[^1];
			if (_inTurn) BuildSegmentLeg(); else BuildTurnLeg();
			_s = Mathf.Min(over, _cum[^1]);
		}
		ApplyPose();
		CheckHits();

		if (_barRed != null)
		{
			_sirenTime = Mathf.Max(0, _sirenTime - dt);
			bool on = _sirenTime > 0;
			float phase = Mathf.PosMod((float)Time.GetTicksMsec() / 1000f, 0.5f);
			((StandardMaterial3D)_barRed.MaterialOverride).EmissionEnergyMultiplier = on && phase < 0.25f ? 4f : 0f;
			((StandardMaterial3D)_barBlue.MaterialOverride).EmissionEnergyMultiplier = on && phase >= 0.25f ? 4f : 0f;
		}
	}

	/// <summary>Velocidade máxima segura considerando quem está à frente.</summary>
	private float ObstacleSpeedLimit(out bool blocked)
	{
		blocked = false;
		bool isBlocked = false;
		if (_ignoreObstacles > 0) return float.MaxValue;
		var pos = GlobalPosition;
		var fwd = Forward;
		float look = 8f + Speed * 2.2f;
		float best = float.MaxValue;

		void Consider(Vector3 p, float lateralLimit, float gap)
		{
			var d = p - pos;
			d.Y = 0;
			float ahead = d.Dot(fwd);
			if (ahead <= 0.5f || ahead > look) return;
			float lateral = Mathf.Abs(d.Dot(RoadNetwork.RightOf(fwd)));
			if (lateral > lateralLimit) return;
			float free = ahead - gap;
			float v = free <= 0 ? 0 : Mathf.Sqrt(2f * 6f * free);
			if (v < best) { best = v; isBlocked = true; }
		}

		foreach (var c in All)
			if (c != this) Consider(c.GlobalPosition, 1.9f, Length + 2.2f);
		foreach (var p in Pedestrian.All)
			if (p.OnRoad && !p.Down) Consider(p.GlobalPosition, 1.6f, 4.2f);
		var player = Player.Instance;
		if (player != null)
		{
			var target = player.CurrentVehicle != null ? player.CurrentVehicle.GlobalPosition : player.GlobalPosition;
			Consider(target, 1.5f, 4.0f);
		}
		foreach (var v in PlayerVehicle.All)
			if (v != player?.CurrentVehicle) Consider(v.GlobalPosition, 1.3f, 4.0f);
		blocked = isBlocked;
		return best;
	}

	/// <summary>Detecta atropelamento / batida com o jogador ou pedestres.</summary>
	private void CheckHits()
	{
		if (Speed < 2.5f) return;
		var pos = GlobalPosition;
		var fwd = Forward;
		var vel = fwd * Speed;
		bool InFront(Vector3 p, float radius)
		{
			var d = p - pos;
			d.Y = 0;
			float ahead = d.Dot(fwd);
			float lateral = Mathf.Abs(d.Dot(RoadNetwork.RightOf(fwd)));
			return ahead > 0 && ahead < Length * 0.5f + radius && lateral < Width * 0.5f + radius * 0.6f;
		}
		foreach (var p in Pedestrian.All)
			if (!p.Down && InFront(p.GlobalPosition, 0.45f))
			{
				p.Knockdown(vel * 0.9f + Vector3.Up * 2.5f);
				Speed *= 0.5f;
			}
		var player = Player.Instance;
		if (player == null || player.IsDown) return;
		if (player.CurrentVehicle != null)
		{
			if (InFront(player.CurrentVehicle.GlobalPosition, 0.7f))
			{
				player.CurrentVehicle.HitByCar(this, vel);
				Speed *= 0.4f;
			}
		}
		else if (InFront(player.GlobalPosition, 0.45f))
		{
			player.HitByCar(vel * 0.9f + Vector3.Up * 2.5f);
			Speed *= 0.5f;
		}
	}
}
