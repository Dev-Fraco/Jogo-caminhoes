using Godot;
using System.Collections.Generic;

namespace EntregadorBR;

/// <summary>
/// Bicicleta / moto do jogador. Física própria de veículo de duas rodas: aceleração,
/// frenagem, esterço que diminui com a velocidade, inclinação nas curvas, batidas com
/// dano e queda do piloto, bateria (bike elétrica) e detecção de infrações.
/// </summary>
public partial class PlayerVehicle : CharacterBody3D
{
	public static readonly List<PlayerVehicle> All = new();

	public VehicleDef Def { get; private set; }
	public Player Rider { get; private set; }
	public float Speed { get; private set; }
	public bool Tipped { get; private set; }
	public float Throttle;   // -1..1
	public float Steer;      // -1..1 (positivo = direita)
	public bool Brake;

	public Node3D LeanPivot { get; private set; }
	public float SpeedKmh => Mathf.Abs(Speed) * 3.6f;
	public float Health => GameState.I.GetHealth(Def.Id);
	public Vector3 Forward => -GlobalBasis.Z;

	private float _yaw;
	private float _steerAngle;
	private float _lean;
	private bool _wasInIntersection;
	private float _crashCooldown;
	private Tween _tipTween;
	private const float Wheelbase = 1.25f;

	public static PlayerVehicle Create(VehicleDef def)
	{
		var v = new PlayerVehicle { Name = "Veiculo_" + def.Id, Def = def };
		v.Build();
		return v;
	}

	private void Build()
	{
		CollisionLayer = 1u << 5;
		CollisionMask = 1u | (1u << 1) | (1u << 3);
		FloorMaxAngle = Mathf.DegToRad(42);
		FloorSnapLength = 0.35f;
		SafeMargin = 0.02f;
		AddChild(new CollisionShape3D
		{
			Shape = new BoxShape3D { Size = new Vector3(0.7f, 1.0f, Def.ModelLength * 0.92f) },
			Position = new Vector3(0, 0.62f, 0),
		});

		LeanPivot = new Node3D { Name = "Lean" };
		AddChild(LeanPivot);
		var model = ModelUtil.InstanceFitted(Def.ModelPath, Def.ModelLength, Def.ModelYawDeg);
		LeanPivot.AddChild(model);
		foreach (var mi in ModelUtil.Meshes(model))
		{
			var mat = mi.GetActiveMaterial(0);
			string mname = mat?.ResourceName ?? "";
			if (mname.Contains("Shadow")) { mi.Visible = false; continue; }
			mi.CastShadow = GeometryInstance3D.ShadowCastingSetting.On;
			if (Def.Kind == VehicleKind.EBike && mname == "Rahmen" && mat is BaseMaterial3D bm)
			{
				var dup = (BaseMaterial3D)bm.Duplicate();
				dup.AlbedoColor = Def.Tint;
				mi.MaterialOverride = dup;
			}
			if (Def.Motorized && mat is BaseMaterial3D mm)
			{
				var dup = (BaseMaterial3D)mm.Duplicate();
				dup.AlbedoColor = Def.Tint.Lerp(Colors.White, 0.45f);
				mi.MaterialOverride = dup;
			}
		}
		if (Def.Kind == VehicleKind.EBike) BuildBattery();
		if (Def.Motorized) BuildTopCase();
	}

	private void BuildBattery()
	{
		LeanPivot.AddChild(new MeshInstance3D
		{
			Mesh = new BoxMesh { Size = new Vector3(0.11f, 0.12f, 0.42f) },
			MaterialOverride = ModelUtil.Mat(new Color(0.08f, 0.08f, 0.1f), 0.4f, 0.3f),
			Position = new Vector3(0, 0.58f, -0.08f),
			RotationDegrees = new Vector3(-28, 0, 0),
		});
		// Motor no cubo da roda traseira.
		LeanPivot.AddChild(new MeshInstance3D
		{
			Mesh = new CylinderMesh { TopRadius = 0.11f, BottomRadius = 0.11f, Height = 0.09f, RadialSegments = 16 },
			MaterialOverride = ModelUtil.Mat(new Color(0.15f, 0.15f, 0.17f), 0.4f, 0.6f),
			Position = new Vector3(0, 0.36f, 0.62f),
			RotationDegrees = new Vector3(0, 0, 90),
		});
	}

	/// <summary>Baú de entregas na garupa da moto.</summary>
	private void BuildTopCase()
	{
		var box = new MeshInstance3D
		{
			Mesh = new BoxMesh { Size = new Vector3(0.5f, 0.45f, 0.45f) },
			MaterialOverride = ModelUtil.Mat(new Color(0.85f, 0.1f, 0.1f), 0.5f),
			Position = new Vector3(0, 1.18f, 0.72f),
		};
		LeanPivot.AddChild(box);
		box.AddChild(new MeshInstance3D
		{
			Mesh = new BoxMesh { Size = new Vector3(0.51f, 0.07f, 0.46f) },
			MaterialOverride = ModelUtil.Mat(new Color(0.98f, 0.78f, 0.1f), 0.5f),
			Position = new Vector3(0, 0.12f, 0),
		});
		box.AddChild(new Label3D
		{
			Text = "ENTREGA JÁ", FontSize = 36, PixelSize = 0.0028f, OutlineSize = 0,
			Position = new Vector3(0, -0.05f, 0.231f),
		});
	}

	public override void _EnterTree() => All.Add(this);
	public override void _ExitTree() => All.Remove(this);

	public void PlaceAt(Vector3 pos, float yaw)
	{
		_yaw = yaw;
		GlobalPosition = pos;
		Rotation = new Vector3(0, yaw, 0);
		Speed = 0;
	}

	/// <summary>Transformação onde o quadril do piloto fica (no espaço local do pivô de inclinação).</summary>
	public Vector3 SeatLocal => Def.SeatOffset;

	public void Mount(Player p)
	{
		Rider = p;
		if (Tipped) Upright();
		Speed = 0;
	}

	public void Dismount()
	{
		Rider = null;
		Throttle = 0; Steer = 0;
	}

	private void Upright()
	{
		_tipTween?.Kill();
		Tipped = false;
		LeanPivot.Rotation = Vector3.Zero;
		LeanPivot.Position = Vector3.Zero;
	}

	public override void _PhysicsProcess(double delta)
	{
		float dt = (float)delta;
		_crashCooldown = Mathf.Max(0, _crashCooldown - dt);
		var gs = GameState.I;

		// Bateria da bike elétrica.
		bool batteryEmpty = false;
		if (Def.HasBattery)
		{
			if (Rider != null && Throttle > 0.05f) gs.EBikeBattery = Mathf.Max(0, gs.EBikeBattery - 0.22f * Throttle * dt);
			else if (Rider == null || Mathf.Abs(Speed) < 0.2f) gs.EBikeBattery = Mathf.Min(100, gs.EBikeBattery + 0.08f * dt);
			batteryEmpty = gs.EBikeBattery <= 0.01f;
		}

		float maxSpeed = Def.MaxSpeed;
		float accel = Def.Acceleration;
		if (batteryEmpty) { maxSpeed = 19f / 3.6f; accel = 1.6f; }
		float health = Health;
		if (health < 35f) maxSpeed *= 0.55f + 0.45f * health / 35f;

		float throttle = Rider != null && !Tipped ? Throttle : 0;
		bool braking = Rider != null && Brake;
		if (braking)
			Speed = Mathf.MoveToward(Speed, 0, Def.BrakeDecel * dt);
		else if (throttle > 0.05f)
		{
			if (Speed < -0.1f) Speed = Mathf.MoveToward(Speed, 0, Def.BrakeDecel * dt);
			else
			{
				float ratio = Mathf.Clamp(Speed / maxSpeed, 0, 1);
				Speed += accel * throttle * (1f - ratio * ratio) * dt;
				if (Speed > maxSpeed) Speed = Mathf.MoveToward(Speed, maxSpeed, 3f * dt);
			}
		}
		else if (throttle < -0.05f)
		{
			if (Speed > 0.3f) Speed = Mathf.MoveToward(Speed, 0, Def.BrakeDecel * -throttle * dt);
			else Speed = Mathf.MoveToward(Speed, -1.6f, 1.5f * dt);
		}
		else
		{
			// Resistência ao rolamento + arrasto do ar + freio-motor nas motos.
			float drag = 0.25f + 0.012f * Speed * Speed + (Def.Motorized ? 0.9f : 0f);
			Speed = Mathf.MoveToward(Speed, 0, drag * dt);
		}

		// Direção: quanto mais rápido, menor o ângulo máximo do guidão.
		float speedRatio = Mathf.Clamp(Mathf.Abs(Speed) / Mathf.Max(Def.MaxSpeed * 0.75f, 1f), 0, 1);
		float maxSteer = Mathf.DegToRad(Mathf.Lerp(34f, 7f, speedRatio));
		float steerInput = Rider != null && !Tipped ? Steer : 0;
		_steerAngle = Mathf.MoveToward(_steerAngle, steerInput * maxSteer, Mathf.DegToRad(120) * dt);
		float yawRate = Speed / Wheelbase * Mathf.Tan(_steerAngle);
		_yaw -= yawRate * dt;
		Rotation = new Vector3(0, _yaw, 0);

		var fwd = new Vector3(-Mathf.Sin(_yaw), 0, -Mathf.Cos(_yaw));
		var v = fwd * Speed;
		v.Y = IsOnFloor() ? -0.5f : Velocity.Y - 9.8f * dt;
		var before = v;
		Velocity = v;
		MoveAndSlide();

		HandleCollisions(before);
		// Ajusta a velocidade ao que realmente aconteceu (ex.: encostou numa parede).
		float actual = new Vector3(Velocity.X, 0, Velocity.Z).Dot(fwd);
		if (Mathf.Abs(actual) < Mathf.Abs(Speed)) Speed = actual;

		// Inclinação visual nas curvas.
		if (!Tipped)
		{
			float targetLean = -_steerAngle * Mathf.Clamp(Mathf.Abs(Speed) / 5f, 0, 1) * 1.25f * Mathf.Sign(Speed == 0 ? 1 : Speed);
			if (Rider == null) targetLean = Mathf.DegToRad(8); // estacionada no descanso (lado esquerdo)
			else if (Mathf.Abs(Speed) < 0.4f) targetLean = Mathf.DegToRad(6); // pé esquerdo no chão
			_lean = Mathf.Lerp(_lean, targetLean, Mathf.Min(1f, 6f * dt));
			LeanPivot.Rotation = new Vector3(0, 0, _lean);
		}

		if (Rider != null) CheckRedLight();
	}

	private void HandleCollisions(Vector3 velBefore)
	{
		if (Rider == null || _crashCooldown > 0) return;
		for (int k = 0; k < GetSlideCollisionCount(); k++)
		{
			var col = GetSlideCollision(k);
			var other = col.GetCollider();
			var n = col.GetNormal();
			if (n.Y > 0.6f) continue; // chão / rampa do meio-fio
			var flatN = new Vector3(n.X, 0, n.Z).Normalized();
			float impact = -new Vector3(velBefore.X, 0, velBefore.Z).Dot(flatN);
			if (other is Pedestrian ped)
			{
				if (ped.Down) continue;
				ped.Knockdown(velBefore * 0.85f + Vector3.Up * 2f);
				PoliceSystem.Report(GlobalPosition, Infraction.RunOver, Def.Motorized);
				DeliveryManager.Instance?.OnRunOver();
				if (Mathf.Abs(Speed) > 6f) Crash(velBefore, impact);
				else Speed *= 0.4f;
				return;
			}
			if (impact * 3.6f > Def.CrashSpeedKmh)
			{
				Crash(velBefore, impact);
				return;
			}
			if (impact > 2f)
			{
				Damage(impact * Def.DamagePerHit * 0.3f);
				Speed *= 0.5f;
			}
		}
	}

	private void Damage(float amount)
	{
		var gs = GameState.I;
		gs.SetHealth(Def.Id, gs.GetHealth(Def.Id) - amount);
	}

	/// <summary>Batida forte: o piloto é arremessado (ragdoll) e o veículo tomba.</summary>
	public void Crash(Vector3 velocity, float impact)
	{
		if (Rider == null || _crashCooldown > 0) return;
		_crashCooldown = 1f;
		Damage(Mathf.Abs(impact) * Def.DamagePerHit * 2.2f + 4f);
		var rider = Rider;
		Rider = null;
		Speed = 0;
		Tipped = true;
		_tipTween?.Kill();
		_tipTween = CreateTween();
		float side = GD.Randf() < 0.5f ? 1 : -1;
		_tipTween.TweenProperty(LeanPivot, "rotation", new Vector3(0, 0, side * Mathf.DegToRad(78)), 0.5f)
			.SetTrans(Tween.TransitionType.Bounce).SetEase(Tween.EaseType.Out);
		_tipTween.Parallel().TweenProperty(LeanPivot, "position", new Vector3(side * -0.15f, 0.05f, 0), 0.5f);
		rider.EjectFromVehicle(velocity * 0.9f + Vector3.Up * (1.5f + velocity.Length() * 0.12f));
		DeliveryManager.Instance?.OnCrash();
		GameState.I.Notify($"Você caiu! {Def.Name} com {Mathf.RoundToInt(Health)}% de condição.");
	}

	/// <summary>Atingido por um carro da IA.</summary>
	public void HitByCar(TrafficCar car, Vector3 carVelocity)
	{
		var rel = carVelocity - Forward * Speed;
		Crash(carVelocity * 0.8f + Forward * Speed * 0.5f, rel.Length());
	}

	private void CheckRedLight()
	{
		bool inside = RoadNetwork.InsideIntersection(GlobalPosition, out var node);
		if (inside && !_wasInIntersection && Mathf.Abs(Speed) > 2f)
		{
			var light = TrafficLight.At(node);
			if (light != null)
			{
				var f = Forward;
				int axis = Mathf.Abs(f.X) > Mathf.Abs(f.Z) ? 0 : 1;
				if (light.State(axis) == LightState.Red)
					PoliceSystem.Report(GlobalPosition, Infraction.RedLight, Def.Motorized);
			}
		}
		_wasInIntersection = inside;
	}
}
