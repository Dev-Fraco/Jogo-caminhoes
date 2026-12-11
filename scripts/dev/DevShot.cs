using Godot;
namespace EntregadorBR;
/// <summary>Ferramenta de desenvolvimento: roda cenários e tira screenshots (não entra no jogo).</summary>
public partial class DevShot : Node
{
	private int _frame;
	private string _sc;
	private Game _game;
	private Camera3D _cam;
	private int _shots;
	public override void _Ready()
	{
		_sc = OS.GetEnvironment("SCENARIO");
		InputSetup.Ensure();
		if (_sc == "menu" || _sc == "creator")
		{
			var main = new Main();
			AddChild(main);
			if (_sc == "creator") main.CallDeferred(Main.MethodName.NewGame);
			return;
		}
		var look = new Appearance();
		GameState.I.NewGame("Teste", look);
		if (_sc == "ride160") { GameState.I.OwnedVehicles.Add("moto160"); GameState.I.CurrentVehicle = "moto160"; GameState.I.HasCnh = true; }
		if (_sc == "rideebike") { GameState.I.OwnedVehicles.Add("ebike"); GameState.I.CurrentVehicle = "ebike"; }
		_game = new Game { Fresh = true, Name = "Game" };
		AddChild(_game);
	}
	private void Shot(string suffix = "")
	{
		var img = GetViewport().GetTexture().GetImage();
		img.SavePng(OS.GetEnvironment("SHOT").Replace(".png", suffix + ".png"));
		_shots++;
	}
	public override void _PhysicsProcess(double delta)
	{
		_frame++;
		var p = Player.Instance;
		switch (_sc)
		{
			case "city":
				if (_frame == 5)
				{
					_cam = new Camera3D { Far = 2000, Fov = 60 };
					AddChild(_cam);
					float s = GameData.CitySize;
					_cam.Position = new Vector3(s * 0.5f, s * 0.75f, s * 1.25f);
					_cam.LookAt(new Vector3(s * 0.5f, 0, s * 0.45f));
					_cam.MakeCurrent();
				}
				if (_frame == 60) { Shot(); Done(); }
				break;
			case "street":
				if (_frame == 90) { Shot(); Done(); }
				break;
			case "ride": case "ride160": case "rideebike":
				if (_frame == 30) p.ToggleMount();
				if (_frame > 40 && _frame < 260) { TouchInput.Move = new Vector2(_frame > 150 && _frame < 190 ? 0.5f : 0f, -1f); }
				if (_frame == 120) Shot("_a");
				if (_frame == 260) { TouchInput.Move = Vector2.Zero; Shot("_b"); }
				if (_frame == 262) { p.Cam.ToggleMode(); }
				if (_frame == 275) { Shot("_fp"); Done(); }
				break;
			case "phone":
				if (_frame == 10) DeliveryManager.Instance.GoOnline();
				if (_frame == 20) Shot("_a");
				if (DeliveryManager.Instance.Stage == DeliveryStage.Offer && _shots == 1 && _frame < 1000) { _frame = 1000; }
				if (_frame == 1030) Shot("_b");
				if (_frame == 1032) DeliveryManager.Instance.Accept();
				if (_frame == 1060) { _game.Phone.Close(); }
				if (_frame == 1100) { Shot("_c"); Done(); }
				if (_frame == 900) { Shot("_timeout"); Done(); }
				break;
			case "crash":
				if (_frame == 30) p.ToggleMount();
				if (_frame > 40 && _frame < 400) TouchInput.Move = new Vector2(0, -1f);
				if (_frame == 400) { TouchInput.Move = Vector2.Zero; Shot("_a"); }
				if (_frame == 470) { Shot("_b"); Done(); }
				break;
			case "pose":
				if (_frame == 20) { GameState.I.OwnedVehicles.Add("ebike"); GameState.I.OwnedVehicles.Add("moto160"); GameState.I.HasCnh = true; }
				foreach (var (f, id, tag) in new[] { (30, "bike", "_bike"), (90, "ebike", "_ebike"), (150, "moto160", "_moto") })
				{
					if (_frame == f) { _game.UseVehicle(id); }
					if (_frame == f + 5) { p.ToggleMount(); }
					if (_frame == f + 40)
					{
						_cam ??= new Camera3D { Fov = 45 };
						if (_cam.GetParent() == null) AddChild(_cam);
						var v = p.CurrentVehicle;
						var side = v.GlobalBasis.X;
						_cam.GlobalPosition = v.GlobalPosition + side * 3.2f - v.GlobalBasis.Z * 0.8f + Vector3.Up * 1.2f;
						_cam.LookAt(v.GlobalPosition + Vector3.Up * 0.9f);
						_cam.MakeCurrent();
					}
					if (_frame == f + 45) { Shot(tag); p.Cam.Camera.MakeCurrent(); }
				}
				if (_frame == 200) Done();
				break;
			case "deliver":
			{
				var dm = DeliveryManager.Instance;
				if (_frame == 10) dm.GoOnline();
				if (dm.Stage == DeliveryStage.Offer) dm.Accept();
				if (dm.Stage == DeliveryStage.ToRestaurant && _frame % 30 == 0) p.GlobalPosition = dm.Current.Restaurant.Door + Vector3.Up * 0.2f;
				if (dm.Stage == DeliveryStage.ToCustomer && _frame % 30 == 0) { GD.Print("picked up; going to ", dm.Current.Customer.Name, " route=", dm.RouteLength); p.GlobalPosition = dm.Current.Customer.Door + Vector3.Up * 0.2f; }
				if (dm.Stage == DeliveryStage.DroppingOff && _frame % 20 == 0) GD.Print("dropping ", dm.Progress);
				if (GameState.I.Deliveries == 1 && _shots == 0) { GD.Print("RESULT: ", dm.LastResult.Replace("\n", " | ")); Shot(); }
				if (_shots == 1 && _frame % 60 == 0) { _game.Phone.Open("deliveries"); }
				if (_shots == 1 && _frame % 60 == 30) { Shot("_phone"); Done(); }
				if (_frame == 3000) Done();
				break;
			}
			case "menu": case "creator":
				if (_frame == 90) { Shot(); Done(); }
				break;
		}
	}
	private void Done()
	{
		GD.Print("DEV DONE frame=", _frame, " pos=", Player.Instance?.GlobalPosition, " veh=", Player.Instance?.CurrentVehicle?.SpeedKmh, " cars=", TrafficCar.All.Count, " peds=", Pedestrian.All.Count, " money=", GameState.I.Money);
		GetTree().Quit();
	}
}
