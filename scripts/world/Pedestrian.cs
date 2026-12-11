using Godot;
using System.Collections.Generic;

namespace EntregadorBR;

/// <summary>
/// Pedestre controlado pela IA: anda pelas calçadas ao redor dos quarteirões e
/// atravessa nas faixas quando o semáforo de pedestres permite. Pode ser atropelado (ragdoll).
/// </summary>
public partial class Pedestrian : AnimatableBody3D
{
	public static readonly List<Pedestrian> All = new();

	public bool OnRoad { get; private set; }
	public bool Down { get; private set; }

	private Humanoid _body;
	private Vector2I _block;        // quarteirão atual
	private int _corner;            // canto atual (0..3) no sentido horário
	private int _sense = 1;         // +1 horário, -1 anti-horário
	private Vector3 _target;
	private bool _crossing;
	private bool _waiting;
	private int _crossRoadAxis;
	private Vector2I _crossNode;
	private Vector2I _crossToBlock;
	private int _crossToCorner;
	private float _speed;
	private float _downTime;
	private float _idleTime;
	private RandomNumberGenerator _rng;
	private CollisionShape3D _shape;

	private static float Inset => GameData.HalfRoad + GameData.SidewalkWidth * 0.5f;

	public static Pedestrian Create(RandomNumberGenerator rng)
	{
		var p = new Pedestrian { Name = "Pedestre", _rng = rng, SyncToPhysics = false };
		p.CollisionLayer = 1u << 3;
		p.CollisionMask = 0;
		bool woman = rng.Randf() < 0.3f;
		p._body = Humanoid.Create(woman ? Humanoid.MichelleModel : Humanoid.AvatarModel);
		p.AddChild(p._body);
		if (!woman) p._body.ApplyAppearance(Appearance.Random(rng));
		p._shape = new CollisionShape3D { Shape = new CapsuleShape3D { Radius = 0.3f, Height = 1.75f }, Position = new Vector3(0, 0.9f, 0) };
		p.AddChild(p._shape);
		p._speed = rng.RandfRange(1.15f, 1.55f);
		return p;
	}

	public override void _EnterTree() => All.Add(this);
	public override void _ExitTree() => All.Remove(this);

	/// <summary>Coloca o pedestre num canto de um quarteirão.</summary>
	public void PlaceAt(Vector2I block, int corner, float t)
	{
		_block = block;
		_corner = corner;
		_sense = _rng.Randf() < 0.5f ? 1 : -1;
		var a = CornerPos(block, corner);
		var b = CornerPos(block, Next(corner));
		GlobalPosition = a.Lerp(b, t) + Vector3.Up * GameData.CurbHeight;
		_corner = Next(corner);
		_target = b;
	}

	private int Next(int c) => (c + _sense + 4) % 4;

	/// <summary>Cantos da calçada: 0 = NO, 1 = NE, 2 = SE, 3 = SO.</summary>
	public static Vector3 CornerPos(Vector2I block, int corner)
	{
		float P = GameData.BlockPitch;
		float x0 = block.X * P + Inset, x1 = (block.X + 1) * P - Inset;
		float z0 = block.Y * P + Inset, z1 = (block.Y + 1) * P - Inset;
		return corner switch
		{
			0 => new Vector3(x0, 0, z0),
			1 => new Vector3(x1, 0, z0),
			2 => new Vector3(x1, 0, z1),
			_ => new Vector3(x0, 0, z1),
		};
	}

	public void Knockdown(Vector3 velocity)
	{
		if (Down) return;
		Down = true;
		_downTime = 0;
		_shape.SetDeferred(CollisionShape3D.PropertyName.Disabled, true);
		_body.StartRagdoll(velocity, new Vector3(_rng.RandfRange(-3, 3), _rng.RandfRange(-2, 2), _rng.RandfRange(-3, 3)));
	}

	public override void _PhysicsProcess(double delta)
	{
		float dt = (float)delta;
		if (Down)
		{
			_downTime += dt;
			if (_downTime > 5f && (_body.RagdollSpeed() < 0.4f || _downTime > 9f))
				GetUp();
			return;
		}
		if (_idleTime > 0)
		{
			_idleTime -= dt;
			_body.Play("idle");
			return;
		}

		var pos = GlobalPosition;
		var flatPos = new Vector3(pos.X, 0, pos.Z);
		var to = _target - flatPos;
		float dist = to.Length();

		if (_waiting)
		{
			var light = TrafficLight.At(_crossNode);
			if (light == null || light.PedestrianCanCross(_crossRoadAxis))
			{
				_waiting = false;
				_crossing = true;
				OnRoad = true;
				_target = CornerPos(_crossToBlock, _crossToCorner);
			}
			else
			{
				_body.Play("idle");
				return;
			}
		}

		if (dist < 0.25f)
		{
			OnRoad = false;
			if (_crossing)
			{
				_crossing = false;
				OnRoad = false;
				_block = _crossToBlock;
				_corner = _crossToCorner;
			}
			ChooseNextTarget();
			return;
		}

		var dir = to / dist;
		float step = Mathf.Min(_speed * (_crossing ? 1.25f : 1f) * dt, dist);
		var next = flatPos + dir * step;
		float y = _crossing && IsOnAsphalt(next) ? 0f : GameData.CurbHeight;
		GlobalPosition = new Vector3(next.X, Mathf.Lerp(pos.Y, y, 0.3f), next.Z);
		var look = new Vector3(dir.X, 0, dir.Z);
		if (look.LengthSquared() > 0.001f)
		{
			var targetBasis = Basis.LookingAt(look, Vector3.Up);
			GlobalBasis = GlobalBasis.Orthonormalized().Slerp(targetBasis, Mathf.Min(1f, 8f * dt));
		}
		_body.Play("walk", 0.25f, _speed / 1.35f);
	}

	private static bool IsOnAsphalt(Vector3 p)
	{
		float P = GameData.BlockPitch;
		float h = GameData.HalfRoad;
		float mx = Mathf.PosMod(p.X + h, P);
		float mz = Mathf.PosMod(p.Z + h, P);
		return mx < GameData.RoadWidth || mz < GameData.RoadWidth;
	}

	private void ChooseNextTarget()
	{
		var here = CornerPos(_block, _corner);
		// Às vezes para um pouco (olhando o celular, esperando alguém...).
		if (_rng.Randf() < 0.08f) _idleTime = _rng.RandfRange(2f, 6f);

		if (_rng.Randf() < 0.35f && TryCross(here)) return;
		int next = Next(_corner);
		_target = CornerPos(_block, next);
		_corner = next;
	}

	/// <summary>Tenta atravessar uma das duas ruas que encostam neste canto.</summary>
	private bool TryCross(Vector3 here)
	{
		int N = GameData.CityBlocks;
		// Cruzamento mais próximo deste canto.
		var node = RoadNetwork.NearestNode(here);
		if (TrafficLight.At(node) == null) return false;
		var c = RoadNetwork.NodePos(node.X, node.Y);
		bool crossX = _rng.Randf() < 0.5f; // atravessar a rua vertical (andando em X)
		var nb = _block;
		int corner = _corner;
		if (crossX)
		{
			int dx = here.X < c.X ? 1 : -1;
			nb = new Vector2I(_block.X + dx, _block.Y);
			corner = corner switch { 0 => 1, 1 => 0, 2 => 3, _ => 2 };
			_crossRoadAxis = 1; // carros dessa rua andam em Z
		}
		else
		{
			int dz = here.Z < c.Z ? 1 : -1;
			nb = new Vector2I(_block.X, _block.Y + dz);
			corner = corner switch { 0 => 3, 3 => 0, 1 => 2, _ => 1 };
			_crossRoadAxis = 0;
		}
		if (nb.X < 0 || nb.Y < 0 || nb.X >= N || nb.Y >= N) return false;
		_crossNode = node;
		_crossToBlock = nb;
		_crossToCorner = corner;
		_waiting = true;
		_target = here;
		return true;
	}

	private void GetUp()
	{
		var hips = _body.HipsGlobalPosition();
		_body.StopRagdoll();
		Down = false;
		_shape.SetDeferred(CollisionShape3D.PropertyName.Disabled, false);
		float y = IsOnAsphalt(hips) ? 0 : GameData.CurbHeight;
		GlobalPosition = new Vector3(hips.X, y, hips.Z);
		// Volta para a calçada mais próxima e segue a vida.
		_crossing = false;
		_waiting = false;
		OnRoad = IsOnAsphalt(hips);
		_target = CornerPos(_block, _corner);
		_idleTime = 1.5f;
	}
}
