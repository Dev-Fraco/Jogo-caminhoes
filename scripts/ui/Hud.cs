using Godot;
using System.Collections.Generic;

namespace EntregadorBR;

/// <summary>Interface do jogo: dinheiro, objetivo, minimapa, velocímetro, avisos e controles de toque.</summary>
public partial class Hud : CanvasLayer
{
	public Game Game;

	private Label _money, _rating, _objective, _speed, _speedUnit, _vehicleInfo;
	private PanelContainer _objectivePanel, _speedPanel;
	private ProgressBar _progress, _health, _battery;
	private VBoxContainer _toasts;
	private TouchButton _btnMount, _btnRun, _btnCam, _btnPhone, _btnEnter, _btnBrake;
	private VirtualJoystick _joy;
	private Control _touchRoot;
	private readonly Queue<string> _pending = new();
	private Poi _nearShop;

	public override void _Ready()
	{
		Layer = 10;
		var root = new Control { MouseFilter = Control.MouseFilterEnum.Ignore, Theme = UiKit.Theme() };
		root.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect);
		AddChild(root);

		// --- Canto superior esquerdo: dinheiro e avaliação
		var stats = UiKit.Panel(new Color(0.05f, 0.06f, 0.08f, 0.72f), 16, 14);
		UiKit.Anchor(stats, Control.LayoutPreset.TopLeft, new Vector2(16, 14), new Vector2(10, 10));
		stats.MouseFilter = Control.MouseFilterEnum.Ignore;
		root.AddChild(stats);
		var sv = UiKit.VBox(2);
		stats.AddChild(sv);
		_money = UiKit.Lbl("R$ 0,00", 34, new Color(0.45f, 1f, 0.55f), HorizontalAlignment.Left, false);
		_rating = UiKit.Lbl("", 18, UiKit.Muted, HorizontalAlignment.Left, false);
		sv.AddChild(_money);
		sv.AddChild(_rating);

		// --- Topo central: objetivo atual
		_objectivePanel = UiKit.Panel(new Color(0.05f, 0.06f, 0.08f, 0.78f), 16, 14);
		_objectivePanel.MouseFilter = Control.MouseFilterEnum.Ignore;
		UiKit.Anchor(_objectivePanel, Control.LayoutPreset.CenterTop, new Vector2(-270, 14), new Vector2(540, 10));
		_objectivePanel.GrowHorizontal = Control.GrowDirection.Both;
		root.AddChild(_objectivePanel);
		var ov = UiKit.VBox(6);
		_objectivePanel.AddChild(ov);
		_objective = UiKit.Lbl("", 22, Colors.White, HorizontalAlignment.Center);
		ov.AddChild(_objective);
		_progress = new ProgressBar { CustomMinimumSize = new Vector2(0, 14), ShowPercentage = false, MaxValue = 1, Visible = false };
		ov.AddChild(_progress);

		// --- Avisos
		_toasts = UiKit.VBox(6);
		UiKit.Anchor(_toasts, Control.LayoutPreset.CenterTop, new Vector2(-280, 130), new Vector2(560, 10));
		_toasts.MouseFilter = Control.MouseFilterEnum.Ignore;
		root.AddChild(_toasts);

		// --- Canto superior direito: minimapa e velocímetro
		var map = new Minimap();
		UiKit.Anchor(map, Control.LayoutPreset.TopRight, new Vector2(-236, 14), new Vector2(220, 220));
		root.AddChild(map);

		_speedPanel = UiKit.Panel(new Color(0.05f, 0.06f, 0.08f, 0.75f), 16, 12);
		_speedPanel.MouseFilter = Control.MouseFilterEnum.Ignore;
		UiKit.Anchor(_speedPanel, Control.LayoutPreset.TopRight, new Vector2(-236, 244), new Vector2(220, 10));
		root.AddChild(_speedPanel);
		var spv = UiKit.VBox(4);
		_speedPanel.AddChild(spv);
		var sh = UiKit.HBox(6);
		spv.AddChild(sh);
		_speed = UiKit.Lbl("0", 40, Colors.White, HorizontalAlignment.Left, false);
		_speedUnit = UiKit.Lbl("km/h", 18, UiKit.Muted, HorizontalAlignment.Left, false);
		_speedUnit.SizeFlagsVertical = Control.SizeFlags.ShrinkEnd;
		sh.AddChild(_speed);
		sh.AddChild(_speedUnit);
		_vehicleInfo = UiKit.Lbl("", 16, UiKit.Muted);
		spv.AddChild(_vehicleInfo);
		_health = new ProgressBar { CustomMinimumSize = new Vector2(0, 10), ShowPercentage = false, MaxValue = 100 };
		_health.AddThemeStyleboxOverride("fill", UiKit.Box(UiKit.Ok, 6, 0));
		spv.AddChild(_health);
		_battery = new ProgressBar { CustomMinimumSize = new Vector2(0, 10), ShowPercentage = false, MaxValue = 100 };
		_battery.AddThemeStyleboxOverride("fill", UiKit.Box(new Color(0.2f, 0.7f, 1f), 6, 0));
		spv.AddChild(_battery);

		// --- Controles de toque
		_touchRoot = new Control { MouseFilter = Control.MouseFilterEnum.Ignore };
		_touchRoot.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect);
		root.AddChild(_touchRoot);

		_joy = new VirtualJoystick();
		UiKit.Anchor(_joy, Control.LayoutPreset.BottomLeft, new Vector2(10, -310), new Vector2(340, 300));
		_touchRoot.AddChild(_joy);

		var c = new Color(0.12f, 0.13f, 0.17f, 0.72f);
		_btnPhone = AddButton("Celular", new Color(0.75f, 0.1f, 0.1f, 0.85f), new Vector2(-120, -330), 100);
		_btnMount = AddButton("Montar", new Color(0.15f, 0.5f, 0.25f, 0.85f), new Vector2(-250, -150), 110);
		_btnRun = AddButton("Correr", c, new Vector2(-130, -140), 120);
		_btnBrake = AddButton("Freio", new Color(0.6f, 0.15f, 0.15f, 0.8f), new Vector2(-130, -140), 120);
		_btnCam = AddButton("1ª / 3ª\npessoa", c, new Vector2(-372, -112), 92);
		_btnCam.FontSize = 16;
		_btnEnter = AddButton("Entrar", new Color(0.2f, 0.45f, 0.85f, 0.9f), new Vector2(-250, -280), 110);

		_btnPhone.Pressed += () => Game.Phone.Toggle();
		_btnMount.Pressed += () => Player.Instance?.ToggleMount();
		_btnRun.Pressed += () => TouchInput.Run = true;
		_btnRun.Released += () => TouchInput.Run = false;
		_btnBrake.Pressed += () => TouchInput.Brake = true;
		_btnBrake.Released += () => TouchInput.Brake = false;
		_btnCam.Pressed += () => Player.Instance?.Cam.ToggleMode();
		_btnEnter.Pressed += () => { if (_nearShop != null) Game.Shop.Open(_nearShop); };

		var gs = GameState.I;
		gs.Notified += OnNotified;
		gs.MoneyChanged += UpdateMoney;
		UpdateMoney();
	}

	public override void _ExitTree()
	{
		var gs = GameState.I;
		gs.Notified -= OnNotified;
		gs.MoneyChanged -= UpdateMoney;
	}

	private TouchButton AddButton(string text, Color color, Vector2 offsetFromBottomRight, float size)
	{
		var b = TouchButton.Make(text, color, size);
		UiKit.Anchor(b, Control.LayoutPreset.BottomRight, offsetFromBottomRight, new Vector2(size, size));
		_touchRoot.AddChild(b);
		return b;
	}

	public void SetTouchVisible(bool v)
	{
		_touchRoot.Visible = v;
		if (!v) { TouchInput.Run = false; TouchInput.Brake = false; }
	}

	private void UpdateMoney()
	{
		var gs = GameState.I;
		_money.Text = GameData.Money(gs.Money);
		_money.AddThemeColorOverride("font_color", gs.Money < 0 ? new Color(1f, 0.4f, 0.35f) : new Color(0.45f, 1f, 0.55f));
	}

	private void OnNotified(string text) => _pending.Enqueue(text);

	private void ShowToast(string text)
	{
		var p = UiKit.Panel(new Color(0.05f, 0.06f, 0.08f, 0.85f), 14, 12);
		p.MouseFilter = Control.MouseFilterEnum.Ignore;
		var l = UiKit.Lbl(text, 21, Colors.White, HorizontalAlignment.Center);
		p.AddChild(l);
		_toasts.AddChild(p);
		while (_toasts.GetChildCount() > 3) _toasts.GetChild(0).QueueFree();
		var tw = p.CreateTween();
		p.Modulate = new Color(1, 1, 1, 0);
		tw.TweenProperty(p, "modulate:a", 1f, 0.2f);
		tw.TweenInterval(4f);
		tw.TweenProperty(p, "modulate:a", 0f, 0.5f);
		tw.TweenCallback(Callable.From(p.QueueFree));
	}

	public override void _Process(double delta)
	{
		while (_pending.Count > 0) ShowToast(_pending.Dequeue());
		var gs = GameState.I;
		var player = Player.Instance;
		if (player == null) return;

		_rating.Text = $"{UiKit.Stars(gs.Rating)} {gs.Rating:0.0}  |  {gs.Deliveries} entregas" + (gs.HasCnh ? "  |  CNH A" : "");

		// Objetivo
		var dm = DeliveryManager.Instance;
		string obj = "";
		_progress.Visible = false;
		if (dm != null)
		{
			switch (dm.Stage)
			{
				case DeliveryStage.Offline: obj = "Abra o celular e fique ONLINE para receber pedidos"; break;
				case DeliveryStage.Searching: obj = "Online - procurando pedidos..."; break;
				case DeliveryStage.Offer: obj = $"Novo pedido! Responda no celular ({Mathf.CeilToInt(dm.Timer)}s)"; break;
				case DeliveryStage.ToRestaurant:
					obj = $"Retire em: {dm.Current.Restaurant.Name}\n{GameData.Km(dm.RouteLength)}  -  {DeliveryManager.FormatTime(dm.Elapsed)}";
					break;
				case DeliveryStage.PickingUp:
					obj = "Retirando o pedido...";
					_progress.Visible = true; _progress.Value = dm.Progress;
					break;
				case DeliveryStage.ToCustomer:
					obj = $"Entregue para {dm.Current.Customer.Name}: {dm.Current.Customer.Address}\n{GameData.Km(dm.RouteLength)}  -  {DeliveryManager.FormatTime(dm.Elapsed)} (previsto {DeliveryManager.FormatTime(dm.Current.ExpectedTime)})";
					break;
				case DeliveryStage.DroppingOff:
					obj = "Entregando...";
					_progress.Visible = true; _progress.Value = dm.Progress;
					break;
			}
		}
		_objective.Text = obj;

		// Veículo
		var veh = player.CurrentVehicle;
		_speedPanel.Visible = veh != null;
		if (veh != null)
		{
			_speed.Text = Mathf.RoundToInt(veh.SpeedKmh).ToString();
			_vehicleInfo.Text = $"{veh.Def.Name}  -  condição {Mathf.RoundToInt(veh.Health)}%" + (veh.Def.HasBattery ? $"  -  bateria {Mathf.RoundToInt(gs.EBikeBattery)}%" : "");
			_health.Value = veh.Health;
			_battery.Visible = veh.Def.HasBattery;
			_battery.Value = gs.EBikeBattery;
		}

		// Botões contextuais
		_btnRun.Visible = veh == null && !player.IsDown;
		_btnBrake.Visible = veh != null;
		_btnMount.Visible = !player.IsDown && (veh != null || player.NearbyVehicle != null);
		_btnMount.SetText(veh != null ? "Descer" : "Montar");
		_nearShop = veh == null && !player.IsDown ? City.Instance?.NearestShop(player.GlobalPosition, 2.6f) : null;
		_btnEnter.Visible = _nearShop != null;
		if (_nearShop != null) _btnEnter.SetText(_nearShop.Kind == PoiKind.Home ? "Casa" : "Entrar");
	}

	public override void _UnhandledInput(InputEvent e)
	{
		if (e.IsActionPressed("phone")) Game.Phone.Toggle();
		else if (e.IsActionPressed("camera")) Player.Instance?.Cam.ToggleMode();
		else if (e.IsActionPressed("mount")) Player.Instance?.ToggleMount();
		else if (e.IsActionPressed("interact") && _nearShop != null) Game.Shop.Open(_nearShop);
	}
}
