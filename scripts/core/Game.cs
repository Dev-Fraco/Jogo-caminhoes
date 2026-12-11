using Godot;

namespace EntregadorBR;

/// <summary>
/// Monta a partida: ambiente (céu, sol, neblina), cidade, trânsito, pedestres,
/// jogador, veículo, sistema de entregas e interface.
/// </summary>
public partial class Game : Node3D
{
	public const int TrafficCars = 12;
	public const int PoliceCars = 2;
	public const int Pedestrians = 18;

	public Main Main;
	public bool Fresh;
	public Hud Hud { get; private set; }
	public PhoneUI Phone { get; private set; }
	public ShopUI Shop { get; private set; }
	public PlayerVehicle ActiveVehicle { get; private set; }

	private Player _player;
	private City _city;
	private CanvasLayer _wardrobe;
	private readonly RandomNumberGenerator _rng = new();

	public override void _Ready()
	{
		_rng.Randomize();
		var gs = GameState.I;
		BuildEnvironment();

		_city = new City { Name = "City" };
		AddChild(_city);
		_city.Build();

		SpawnTraffic();
		SpawnPedestrians();

		AddChild(new DeliveryManager { Name = "DeliveryManager" });
		AddChild(new RouteDisplay { Name = "Route" });

		_player = new Player();
		AddChild(_player);
		_player.Setup(gs.Look);
		if (gs.HasPosition && !Fresh)
			_player.PlaceAt(gs.PlayerPosition + Vector3.Up * 0.3f, gs.PlayerYaw);
		else
		{
			var home = _city.Home;
			// Olhando ao longo da calçada (a câmera não fica dentro do prédio).
			var along = home.Facing.Cross(Vector3.Up);
			_player.PlaceAt(home.Door + Vector3.Up * 0.2f, Mathf.Atan2(along.X, along.Z));
		}

		Hud = new Hud { Game = this, Name = "Hud" };
		AddChild(Hud);
		Phone = new PhoneUI { Game = this, Name = "Phone" };
		AddChild(Phone);
		Shop = new ShopUI { Game = this, Name = "Shop" };
		AddChild(Shop);

		if (!gs.OwnedVehicles.Contains(gs.CurrentVehicle)) gs.CurrentVehicle = gs.OwnedVehicles[0];
		UseVehicle(gs.CurrentVehicle);

		gs.AutoSaveEnabled = true;
		if (Fresh)
		{
			gs.Notify($"Bem-vindo, {gs.PlayerName}! Sua bicicleta está ao seu lado.");
			gs.Notify("Monte nela e abra o celular para ficar online.");
		}
		else gs.Notify("Jogo carregado. Bom trabalho!");
	}

	private void BuildEnvironment()
	{
		var skyMat = new ProceduralSkyMaterial
		{
			SkyTopColor = new Color(0.24f, 0.46f, 0.82f),
			SkyHorizonColor = new Color(0.68f, 0.78f, 0.9f),
			GroundBottomColor = new Color(0.25f, 0.27f, 0.3f),
			GroundHorizonColor = new Color(0.62f, 0.68f, 0.74f),
			SunAngleMax = 30f,
		};
		var env = new Godot.Environment
		{
			BackgroundMode = Godot.Environment.BGMode.Sky,
			Sky = new Sky { SkyMaterial = skyMat },
			AmbientLightSource = Godot.Environment.AmbientSource.Sky,
			AmbientLightEnergy = 0.85f,
			ReflectedLightSource = Godot.Environment.ReflectionSource.Sky,
			TonemapMode = Godot.Environment.ToneMapper.Filmic,
			TonemapWhite = 6f,
			FogEnabled = true,
			FogLightColor = new Color(0.72f, 0.8f, 0.9f),
			FogDensity = 0.0022f,
			FogSkyAffect = 0.2f,
			GlowEnabled = true,
			GlowIntensity = 0.35f,
			GlowBloom = 0.05f,
		};
		AddChild(new WorldEnvironment { Environment = env });
		var sun = new DirectionalLight3D
		{
			Name = "Sol",
			RotationDegrees = new Vector3(-50, -35, 0),
			LightColor = new Color(1f, 0.95f, 0.86f),
			LightEnergy = 1.3f,
			ShadowEnabled = true,
			DirectionalShadowMode = DirectionalLight3D.ShadowMode.Parallel2Splits,
			DirectionalShadowMaxDistance = 85f,
		};
		AddChild(sun);
	}

	private void SpawnTraffic()
	{
		int N = GameData.CityBlocks;
		var used = new System.Collections.Generic.HashSet<(Vector2I, int)>();
		for (int k = 0; k < TrafficCars; k++)
		{
			Vector2I node;
			int dir;
			int guard = 0;
			do
			{
				node = new Vector2I(_rng.RandiRange(0, N), _rng.RandiRange(0, N));
				dir = _rng.RandiRange(0, 3);
			} while ((!RoadNetwork.HasRoad(node, dir) || used.Contains((node, dir))) && guard++ < 200);
			used.Add((node, dir));
			var car = TrafficCar.Create(k < PoliceCars, _rng);
			AddChild(car);
			car.PlaceOnSegment(node, dir, _rng.RandfRange(0.1f, 0.8f));
		}
	}

	private void SpawnPedestrians()
	{
		int N = GameData.CityBlocks;
		for (int k = 0; k < Pedestrians; k++)
		{
			var p = Pedestrian.Create(_rng);
			AddChild(p);
			p.PlaceAt(new Vector2I(_rng.RandiRange(0, N - 1), _rng.RandiRange(0, N - 1)), _rng.RandiRange(0, 3), _rng.Randf());
		}
	}

	public override void _Process(double delta)
	{
		var gs = GameState.I;
		if (_player == null) return;
		if (_player.CurrentVehicle != null)
		{
			gs.PlayerPosition = _player.CurrentVehicle.GlobalPosition;
			gs.PlayerYaw = _player.CurrentVehicle.Rotation.Y;
		}
		else if (!_player.IsDown)
		{
			gs.PlayerPosition = _player.GlobalPosition;
			gs.PlayerYaw = _player.Yaw;
		}
		gs.HasPosition = true;
	}

	/// <summary>Troca o veículo em uso e o coloca perto do jogador (ou na porta da loja).</summary>
	public void UseVehicle(string id, Poi at = null)
	{
		var def = GameData.GetVehicle(id);
		if (def == null) return;
		var gs = GameState.I;
		_player.ForceOnFoot();
		if (ActiveVehicle != null)
		{
			ActiveVehicle.QueueFree();
			ActiveVehicle = null;
		}
		gs.CurrentVehicle = id;
		var v = PlayerVehicle.Create(def);
		AddChild(v);
		Vector3 pos;
		float yaw;
		if (at != null)
		{
			var along = at.Facing.Cross(Vector3.Up);
			pos = at.Door + at.Facing * 0.8f + along * 2.2f;
			yaw = Mathf.Atan2(-along.X, -along.Z);
		}
		else
		{
			yaw = _player.Yaw;
			var right = new Vector3(Mathf.Cos(yaw), 0, -Mathf.Sin(yaw));
			pos = _player.GlobalPosition + right * 1.3f;
		}
		v.PlaceAt(pos + Vector3.Up * 0.25f, yaw);
		ActiveVehicle = v;
		if (at != null) _player.PlaceAt(at.Door + Vector3.Up * 0.1f, _player.Yaw);
		gs.Save();
	}

	public void OpenWardrobe()
	{
		if (_wardrobe != null) return;
		_wardrobe = new CanvasLayer { Layer = 40 };
		AddChild(_wardrobe);
		Hud.SetTouchVisible(false);
		var creator = CharacterCreator.Make(false, (name, look) =>
		{
			var gs = GameState.I;
			gs.PlayerName = name;
			gs.Look = look.Clone();
			_player.ApplyLook(gs.Look);
			gs.Save();
			CloseWardrobe();
			gs.Notify("Visual atualizado!");
		}, CloseWardrobe);
		_wardrobe.AddChild(creator);
	}

	private void CloseWardrobe()
	{
		_wardrobe?.QueueFree();
		_wardrobe = null;
		Hud.SetTouchVisible(true);
	}

	public void OnBackPressed()
	{
		if (_wardrobe != null) CloseWardrobe();
		else if (Shop.IsOpen) Shop.Close();
		else Phone.Toggle();
	}

	public void ExitToMenu()
	{
		GameState.I.Save();
		Main.ShowMenu();
	}
}
