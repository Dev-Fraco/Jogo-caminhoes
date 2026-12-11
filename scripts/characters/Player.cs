using Godot;

namespace EntregadorBR;

/// <summary>Estado dos controles de toque (preenchido pela HUD).</summary>
public static class TouchInput
{
	public static Vector2 Move;      // joystick virtual (-1..1), y negativo = para frente
	public static bool Run;
	public static bool Brake;
	public static int JoystickTouchIndex = -1;
}

/// <summary>
/// O entregador controlado pelo jogador. A pé usa um CharacterBody3D; ao montar,
/// o corpo vai para o banco do veículo e os comandos passam a pilotar.
/// </summary>
public partial class Player : CharacterBody3D
{
	public static Player Instance { get; private set; }

	public const float WalkSpeed = 1.7f;
	public const float RunSpeed = 5.0f;

	public Humanoid Body { get; private set; }
	public CameraRig Cam { get; private set; }
	public PlayerVehicle CurrentVehicle { get; private set; }
	public bool IsDown { get; private set; }
	public PlayerVehicle NearbyVehicle { get; private set; }

	private float _downTime;
	private float _yaw;
	private CollisionShape3D _shape;
	private const uint Layer = 1u << 2;
	private const uint Mask = 1u | (1u << 1) | (1u << 3) | (1u << 5);

	public override void _EnterTree() => Instance = this;

	public override void _ExitTree()
	{
		if (Instance == this) Instance = null;
	}

	public void Setup(Appearance look)
	{
		Name = "Player";
		CollisionLayer = Layer;
		CollisionMask = Mask;
		FloorMaxAngle = Mathf.DegToRad(46);
		FloorSnapLength = 0.3f;
		_shape = new CollisionShape3D { Shape = new CapsuleShape3D { Radius = 0.32f, Height = 1.78f }, Position = new Vector3(0, 0.89f, 0) };
		AddChild(_shape);
		Body = Humanoid.Create(Humanoid.AvatarModel);
		AddChild(Body);
		Body.ApplyAppearance(look);
		Body.SetBag(true);
		Cam = new CameraRig { Name = "CameraRig" };
		AddChild(Cam);
		Cam.Init(this);
	}

	public void ApplyLook(Appearance look) => Body.ApplyAppearance(look);

	public void PlaceAt(Vector3 pos, float yaw)
	{
		GlobalPosition = pos;
		_yaw = yaw;
		Rotation = new Vector3(0, yaw, 0);
		Cam.SnapBehind(yaw);
	}

	public float Yaw => _yaw;

	private Vector2 ReadMove()
	{
		var k = Input.GetVector("move_left", "move_right", "move_forward", "move_back");
		var m = TouchInput.Move + k;
		return m.LengthSquared() > 1 ? m.Normalized() : m;
	}

	public override void _PhysicsProcess(double delta)
	{
		float dt = (float)delta;
		if (IsDown)
		{
			UpdateDown(dt);
			return;
		}
		if (CurrentVehicle != null)
		{
			UpdateRiding();
			return;
		}
		UpdateOnFoot(dt);
	}

	private void UpdateOnFoot(float dt)
	{
		var input = ReadMove();
		bool run = TouchInput.Run || Input.IsActionPressed("run") || input.Length() > 0.95f && TouchInput.Move != Vector2.Zero && TouchInput.Run;
		float camYaw = Cam.Yaw;
		var fwd = new Vector3(-Mathf.Sin(camYaw), 0, -Mathf.Cos(camYaw));
		var right = new Vector3(Mathf.Cos(camYaw), 0, -Mathf.Sin(camYaw));
		var dir = right * input.X + fwd * -input.Y;
		float mag = Mathf.Clamp(dir.Length(), 0, 1);
		float speed = (run ? RunSpeed : WalkSpeed) * mag;
		if (!run && mag > 0.1f) speed = Mathf.Max(speed, 0.9f);

		var v = Velocity;
		var horiz = dir.LengthSquared() > 0.0001f ? dir.Normalized() * speed : Vector3.Zero;
		var current = new Vector3(v.X, 0, v.Z);
		current = current.MoveToward(horiz, 18f * dt);
		v.X = current.X; v.Z = current.Z;
		v.Y = IsOnFloor() ? -0.5f : v.Y - 9.8f * dt;
		Velocity = v;
		MoveAndSlide();

		if (Cam.FirstPerson) _yaw = camYaw;
		else if (current.LengthSquared() > 0.05f)
			_yaw = Mathf.LerpAngle(_yaw, Mathf.Atan2(-current.X, -current.Z), Mathf.Min(1f, 10f * dt));
		Rotation = new Vector3(0, _yaw, 0);

		float hs = current.Length();
		if (hs < 0.15f) Body.Play("idle", 0.3f);
		else if (hs < 2.6f) Body.Play("walk", 0.25f, hs / 1.45f);
		else Body.Play("run", 0.25f, hs / 4.6f);

		NearbyVehicle = null;
		float best = 2.8f * 2.8f;
		foreach (var veh in PlayerVehicle.All)
		{
			float d = veh.GlobalPosition.DistanceSquaredTo(GlobalPosition);
			if (d < best) { best = d; NearbyVehicle = veh; }
		}
	}

	private void UpdateRiding()
	{
		var veh = CurrentVehicle;
		var input = ReadMove();
		veh.Throttle = -input.Y;
		veh.Steer = input.X;
		veh.Brake = TouchInput.Brake || Input.IsActionPressed("brake");
		GlobalPosition = veh.GlobalPosition;
		_yaw = veh.Rotation.Y;
		Rotation = new Vector3(0, _yaw, 0);
		Body.Play(veh.SpeedKmh < 1.5f && Mathf.Abs(veh.Throttle) < 0.1f ? "ride_stop" : "ride", 0.3f);
		NearbyVehicle = null;
	}

	// ------------------------------------------------------------- Montar / descer

	public bool CanMount(PlayerVehicle v, out string reason)
	{
		reason = "";
		if (v.Def.RequiresCnh && !GameState.I.HasCnh)
		{
			reason = "Você precisa de CNH categoria A para pilotar moto. Vá à Autoescola Via Legal.";
			return false;
		}
		if (v.Health <= 0)
		{
			reason = "Veículo quebrado! Leve até a Oficina do Zé.";
			return false;
		}
		return true;
	}

	public void ToggleMount()
	{
		if (IsDown) return;
		if (CurrentVehicle != null)
		{
			if (CurrentVehicle.SpeedKmh > 6f)
			{
				GameState.I.Notify("Reduza a velocidade para descer.");
				return;
			}
			Dismount();
			return;
		}
		var v = NearbyVehicle;
		if (v == null) return;
		if (!CanMount(v, out var reason))
		{
			GameState.I.Notify(reason);
			return;
		}
		Mount(v);
	}

	private void Mount(PlayerVehicle v)
	{
		CurrentVehicle = v;
		v.Mount(this);
		CollisionLayer = 0;
		CollisionMask = 0;
		Velocity = Vector3.Zero;
		RemoveChild(Body);
		v.LeanPivot.AddChild(Body);
		float s = GameState.I.Look.Height;
		Body.Transform = new Transform3D(Basis.Identity.Scaled(Vector3.One * s), v.SeatLocal - Vector3.Up * Body.HipsRestHeight * s);
		Body.SetHelmet(v.Def.Motorized, new Color(0.95f, 0.95f, 0.95f));
		Body.SetBag(!v.Def.Motorized);
		Body.Play("ride", 0.1f);
		Cam.SnapBehind(v.Rotation.Y);
	}

	private void ReturnBodyToPlayer()
	{
		var g = Body.GlobalTransform;
		Body.GetParent()?.RemoveChild(Body);
		AddChild(Body);
		Body.GlobalTransform = g;
	}

	private void Dismount()
	{
		var v = CurrentVehicle;
		CurrentVehicle = null;
		v.Dismount();
		var left = -v.GlobalBasis.X;
		ReturnBodyToPlayer();
		GlobalPosition = v.GlobalPosition + left * 0.9f + Vector3.Up * 0.15f;
		float s = GameState.I.Look.Height;
		Body.Transform = new Transform3D(Basis.Identity.Scaled(Vector3.One * s), Vector3.Zero);
		CollisionLayer = Layer;
		CollisionMask = Mask;
		Body.SetHelmet(false, Colors.White);
		Body.SetBag(true);
		Body.Play("idle", 0.2f);
	}

	/// <summary>Chamado pelo veículo numa batida forte.</summary>
	public void EjectFromVehicle(Vector3 velocity)
	{
		CurrentVehicle = null;
		ReturnBodyToPlayer();
		Velocity = Vector3.Zero;
		FallDown(velocity);
	}

	/// <summary>Atropelado por um carro enquanto estava a pé.</summary>
	public void HitByCar(Vector3 velocity)
	{
		if (IsDown) return;
		DeliveryManager.Instance?.OnCrash();
		GameState.I.Notify("Você foi atropelado! Cuidado ao atravessar a rua.");
		FallDown(velocity);
	}

	private void FallDown(Vector3 velocity)
	{
		IsDown = true;
		_downTime = 0;
		CollisionLayer = 0;
		CollisionMask = 0;
		Body.StartRagdoll(velocity, new Vector3((float)GD.RandRange(-4, 4), (float)GD.RandRange(-2, 2), (float)GD.RandRange(-4, 4)));
	}

	private void UpdateDown(float dt)
	{
		_downTime += dt;
		if (_downTime < 2.5f) return;
		if (_downTime < 7f && Body.RagdollSpeed() > 0.5f) return;
		var hips = Body.HipsGlobalPosition();
		float groundY = 0;
		var space = GetWorld3D().DirectSpaceState;
		var q = PhysicsRayQueryParameters3D.Create(hips + Vector3.Up * 1.5f, hips + Vector3.Down * 3f, 1u);
		var hit = space.IntersectRay(q);
		if (hit.Count > 0) groundY = ((Vector3)hit["position"]).Y;
		var fwd = Body.RagdollForward();
		Body.StopRagdoll();
		float s = GameState.I.Look.Height;
		Body.Transform = new Transform3D(Basis.Identity.Scaled(Vector3.One * s), Vector3.Zero);
		GlobalPosition = new Vector3(hips.X, groundY + 0.05f, hips.Z);
		_yaw = Mathf.Atan2(-fwd.X, -fwd.Z);
		Rotation = new Vector3(0, _yaw, 0);
		Body.SetHelmet(false, Colors.White);
		Body.SetBag(true);
		CollisionLayer = Layer;
		CollisionMask = Mask;
		IsDown = false;
	}

	/// <summary>Teletransporta (usado ao comprar veículo ou carregar o jogo).</summary>
	public void ForceOnFoot()
	{
		if (CurrentVehicle != null) Dismount();
		if (IsDown)
		{
			Body.StopRagdoll();
			IsDown = false;
			CollisionLayer = Layer;
			CollisionMask = Mask;
			float s = GameState.I.Look.Height;
			Body.Transform = new Transform3D(Basis.Identity.Scaled(Vector3.One * s), Vector3.Zero);
		}
	}
}
