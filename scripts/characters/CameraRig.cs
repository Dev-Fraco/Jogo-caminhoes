using Godot;

namespace EntregadorBR;

/// <summary>
/// Câmera em terceira pessoa (braço com mola que evita atravessar prédios) ou em
/// primeira pessoa (na cabeça do personagem). Arrastar o dedo na tela gira a câmera.
/// </summary>
public partial class CameraRig : Node3D
{
	public Camera3D Camera { get; private set; }
	private Camera3D _fpCam;
	public float Yaw { get; private set; }
	public float Pitch { get; private set; } = -0.28f;
	public bool FirstPerson { get; private set; }

	private SpringArm3D _arm;
	private Player _player;
	private float _idle = 10f;
	private float _fpOffset;
	private float _fpPitch;

	public void Init(Player p)
	{
		_player = p;
		TopLevel = true;
		_arm = new SpringArm3D { SpringLength = 4.2f, CollisionMask = 1u, Margin = 0.25f, Position = new Vector3(0, 1.55f, 0) };
		_arm.Shape = new SphereShape3D { Radius = 0.25f };
		AddChild(_arm);
		Camera = new Camera3D { Fov = 68, Near = 0.06f, Far = 600f, Current = true };
		_arm.AddChild(Camera);
		_fpCam = new Camera3D { Fov = 75, Near = 0.05f, Far = 600f, TopLevel = true };
		_fpCam.SetCullMaskValue(2, false);
		AddChild(_fpCam);
		SetFirstPerson(GameState.I.FirstPerson);
	}

	public void SnapBehind(float yaw)
	{
		Yaw = yaw;
		_fpOffset = 0;
	}

	public void ToggleMode() => SetFirstPerson(!FirstPerson);

	public void SetFirstPerson(bool fp)
	{
		FirstPerson = fp;
		GameState.I.FirstPerson = fp;
		if (fp) { _fpPitch = 0; _fpCam.MakeCurrent(); }
		else Camera.MakeCurrent();
	}

	public override void _UnhandledInput(InputEvent e)
	{
		Vector2 rel = Vector2.Zero;
		if (e is InputEventScreenDrag drag && drag.Index != TouchInput.JoystickTouchIndex)
			rel = drag.Relative;
		else if (e is InputEventMouseMotion mm && (mm.ButtonMask & MouseButtonMask.Right) != 0)
			rel = mm.Relative;
		if (rel == Vector2.Zero) return;
		float sens = 0.0055f;
		if (FirstPerson)
		{
			if (_player.CurrentVehicle != null) _fpOffset = Mathf.Clamp(_fpOffset - rel.X * sens, -1.9f, 1.9f);
			else Yaw -= rel.X * sens;
			_fpPitch = Mathf.Clamp(_fpPitch - rel.Y * sens * 0.8f, -1.2f, 1.1f);
		}
		else
		{
			Yaw -= rel.X * sens;
			Pitch = Mathf.Clamp(Pitch - rel.Y * sens * 0.7f, -1.1f, 0.35f);
		}
		_idle = 0;
	}

	public override void _Process(double delta)
	{
		if (_player == null) return;
		float dt = (float)delta;
		_idle += dt;
		var veh = _player.CurrentVehicle;
		Vector3 target = veh != null ? veh.GlobalPosition : _player.IsDown ? _player.Body.HipsGlobalPosition() + Vector3.Down * 0.7f : _player.GlobalPosition;
		GlobalPosition = GlobalPosition.DistanceSquaredTo(target) > 400 ? target : GlobalPosition.Lerp(target, Mathf.Min(1f, 14f * dt));

		if (veh != null)
		{
			float vy = veh.Rotation.Y;
			if (!FirstPerson && _idle > 1.3f && veh.SpeedKmh > 5f)
				Yaw = Mathf.LerpAngle(Yaw, vy, Mathf.Min(1f, 2.2f * dt));
			if (FirstPerson && _idle > 1.5f)
				_fpOffset = Mathf.Lerp(_fpOffset, 0, Mathf.Min(1f, 2.5f * dt));
		}

		bool fpActive = FirstPerson && !_player.IsDown;
		if (fpActive != _fpCam.Current)
		{
			if (fpActive) _fpCam.MakeCurrent(); else Camera.MakeCurrent();
		}
		if (fpActive)
		{
			var head = _player.Body.HeadAnchor.GlobalPosition;
			float yaw = veh != null ? veh.Rotation.Y + _fpOffset : Yaw;
			_fpCam.GlobalTransform = new Transform3D(Basis.FromEuler(new Vector3(_fpPitch, yaw, 0)), head);
		}

		Rotation = new Vector3(0, Yaw, 0);
		_arm.Rotation = new Vector3(Pitch, 0, 0);
		float len = veh != null ? 5.2f + veh.SpeedKmh * 0.02f : 4.0f;
		_arm.SpringLength = Mathf.Lerp(_arm.SpringLength, len, Mathf.Min(1f, 3f * dt));
		// O SpringArm3D posiciona a câmera filha automaticamente no fim do braço.
	}
}
