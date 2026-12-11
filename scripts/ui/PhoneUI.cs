using Godot;
using System;

namespace EntregadorBR;

/// <summary>
/// Celular do entregador. App "Entrega Já" (ficar online, aceitar/recusar pedidos,
/// acompanhar a entrega), Carteira, Garagem e Ajustes.
/// </summary>
public partial class PhoneUI : CanvasLayer
{
	public Game Game;
	public bool IsOpen { get; private set; }

	private const float W = 390, H = 690;
	private Control _root;
	private PanelContainer _phone;
	private VBoxContainer _content;
	private Label _clock, _title;
	private string _screen = "home";
	private DeliveryStage _shownStage = (DeliveryStage)(-1);
	private Action _tick;
	private Tween _tween;
	private int _autoOpened = -1;

	public override void _Ready()
	{
		Layer = 20;
		_root = new Control { MouseFilter = Control.MouseFilterEnum.Ignore, Theme = UiKit.Theme() };
		_root.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect);
		AddChild(_root);

		// Moldura do celular
		_phone = UiKit.Panel(new Color(0.03f, 0.03f, 0.04f), 34, 12);
		UiKit.Anchor(_phone, Control.LayoutPreset.CenterRight, new Vector2(40, -H / 2), new Vector2(W, H));
		_root.AddChild(_phone);
		var screen = UiKit.Panel(new Color(0.94f, 0.94f, 0.96f), 24, 0);
		_phone.AddChild(screen);
		var col = UiKit.VBox(0);
		screen.AddChild(col);

		// Barra de status
		var status = UiKit.Panel(new Color(0.1f, 0.1f, 0.12f), 0, 8);
		col.AddChild(status);
		var sh = UiKit.HBox();
		status.AddChild(sh);
		_clock = UiKit.Lbl("12:00", 16, Colors.White, HorizontalAlignment.Left, false);
		sh.AddChild(_clock);
		sh.AddChild(new Control { SizeFlagsHorizontal = Control.SizeFlags.ExpandFill });
		sh.AddChild(UiKit.Lbl("4G  100%", 16, Colors.White, HorizontalAlignment.Left, false));

		// Cabeçalho do app
		var header = UiKit.Panel(UiKit.Brand, 0, 12);
		col.AddChild(header);
		var hh = UiKit.HBox();
		header.AddChild(hh);
		_title = UiKit.Lbl("Início", 24, Colors.White, HorizontalAlignment.Left, false);
		_title.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill;
		hh.AddChild(_title);
		hh.AddChild(UiKit.Btn("Fechar", Close, UiKit.BrandDark, 16));

		var scroll = new ScrollContainer { SizeFlagsVertical = Control.SizeFlags.ExpandFill, HorizontalScrollMode = ScrollContainer.ScrollMode.Disabled };
		col.AddChild(scroll);
		var margin = new MarginContainer { SizeFlagsHorizontal = Control.SizeFlags.ExpandFill };
		foreach (var side in new[] { "left", "right", "top", "bottom" }) margin.AddThemeConstantOverride("margin_" + side, 14);
		scroll.AddChild(margin);
		_content = UiKit.VBox(12);
		_content.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill;
		margin.AddChild(_content);

		// Barra de navegação
		var nav = UiKit.Panel(new Color(0.86f, 0.86f, 0.9f), 0, 8);
		col.AddChild(nav);
		var nh = UiKit.HBox(6);
		nav.AddChild(nh);
		void Nav(string label, string scr)
		{
			var b = UiKit.Btn(label, () => Show(scr), new Color(0.3f, 0.31f, 0.36f), 15);
			b.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill;
			nh.AddChild(b);
		}
		Nav("Início", "home");
		Nav("Pedidos", "deliveries");
		Nav("Carteira", "wallet");
		Nav("Garagem", "garage");

		_phone.Visible = false;
		Show("home");
	}

	public void Toggle()
	{
		if (IsOpen) Close(); else Open();
	}

	public void Open(string screen = null)
	{
		if (screen != null) Show(screen);
		if (IsOpen) return;
		IsOpen = true;
		_phone.Visible = true;
		_tween?.Kill();
		_tween = CreateTween();
		_phone.OffsetLeft = 40; _phone.OffsetRight = 40 + W;
		_tween.TweenProperty(_phone, "offset_left", -W - 24, 0.25f).SetTrans(Tween.TransitionType.Cubic).SetEase(Tween.EaseType.Out);
		_tween.Parallel().TweenProperty(_phone, "offset_right", -24f, 0.25f).SetTrans(Tween.TransitionType.Cubic).SetEase(Tween.EaseType.Out);
	}

	public void Close()
	{
		if (!IsOpen) return;
		IsOpen = false;
		_tween?.Kill();
		_tween = CreateTween();
		_tween.TweenProperty(_phone, "offset_left", 40f, 0.2f);
		_tween.Parallel().TweenProperty(_phone, "offset_right", 40 + W, 0.2f);
		_tween.TweenCallback(Callable.From(() => _phone.Visible = false));
	}

	public void Show(string screen)
	{
		_screen = screen;
		_shownStage = (DeliveryStage)(-1);
		Rebuild();
	}

	public override void _Process(double delta)
	{
		var t = Time.GetTimeDictFromSystem();
		_clock.Text = $"{(int)t["hour"]:00}:{(int)t["minute"]:00}";
		var dm = DeliveryManager.Instance;
		if (dm != null && dm.Stage != _shownStage && (_screen == "deliveries" || _screen == "home"))
			Rebuild();
		if (dm != null && dm.Stage == DeliveryStage.Offer && dm.Current != null && _autoOpened != dm.Current.Id)
		{
			_autoOpened = dm.Current.Id;
			Open("deliveries");
		}
		_tick?.Invoke();
	}

	private void Clear()
	{
		foreach (var c in _content.GetChildren()) c.QueueFree();
		_tick = null;
	}

	private Label Text(string s, int size = 20, Color? color = null)
	{
		var l = UiKit.Lbl(s, size, color ?? new Color(0.12f, 0.12f, 0.15f));
		_content.AddChild(l);
		return l;
	}

	private PanelContainer CardBox(out VBoxContainer v, Color? bg = null)
	{
		var p = UiKit.Panel(bg ?? Colors.White, 16, 14);
		v = UiKit.VBox(6);
		p.AddChild(v);
		_content.AddChild(p);
		return p;
	}

	private static Label Dark(string s, int size = 19, Color? c = null) => UiKit.Lbl(s, size, c ?? new Color(0.12f, 0.12f, 0.15f));

	private void Rebuild()
	{
		Clear();
		var dm = DeliveryManager.Instance;
		if (dm != null) _shownStage = dm.Stage;
		switch (_screen)
		{
			case "deliveries": BuildDeliveries(); break;
			case "wallet": BuildWallet(); break;
			case "garage": BuildGarage(); break;
			case "settings": BuildSettings(); break;
			default: BuildHome(); break;
		}
	}

	private void BuildHome()
	{
		_title.Text = "Início";
		var gs = GameState.I;
		Text($"Olá, {gs.PlayerName}!", 26);
		Text($"Saldo: {GameData.Money(gs.Money)}", 22, new Color(0.1f, 0.5f, 0.2f));
		var grid = new GridContainer { Columns = 2 };
		grid.AddThemeConstantOverride("h_separation", 12);
		grid.AddThemeConstantOverride("v_separation", 12);
		_content.AddChild(grid);
		void App(string name, string sub, Color c, Action a)
		{
			var b = UiKit.Btn(name + "\n" + sub, a, c, 18, new Vector2(160, 110));
			b.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill;
			grid.AddChild(b);
		}
		var dm = DeliveryManager.Instance;
		string st = dm == null ? "" : dm.Stage == DeliveryStage.Offline ? "offline" : "online";
		App("Entrega Já", st, UiKit.Brand, () => Show("deliveries"));
		App("Carteira", "ganhos", new Color(0.12f, 0.55f, 0.3f), () => Show("wallet"));
		App("Garagem", "veículos", new Color(0.2f, 0.35f, 0.7f), () => Show("garage"));
		App("Ajustes", "jogo", new Color(0.35f, 0.36f, 0.4f), () => Show("settings"));
		Text("Dica: lojas, autoescola e oficina aparecem como quadrados coloridos no minimapa.", 16, new Color(0.4f, 0.4f, 0.45f));
	}

	private void BuildDeliveries()
	{
		_title.Text = "Entrega Já";
		var dm = DeliveryManager.Instance;
		if (dm == null) return;
		switch (dm.Stage)
		{
			case DeliveryStage.Offline:
			{
				Text("Você está OFFLINE", 24);
				Text("Fique online para começar a receber pedidos dos restaurantes da região.", 18);
				var b = UiKit.Btn("FICAR ONLINE", dm.GoOnline, UiKit.Ok, 24, new Vector2(0, 70));
				_content.AddChild(b);
				break;
			}
			case DeliveryStage.Searching:
			{
				var l = Text("Procurando pedidos", 24);
				int dots = 0;
				float acc = 0;
				_tick = () =>
				{
					acc += (float)GetProcessDeltaTime();
					if (acc > 0.4f) { acc = 0; dots = (dots + 1) % 4; l.Text = "Procurando pedidos" + new string('.', dots); }
				};
				Text("Fique perto dos restaurantes para receber pedidos mais rápido.", 17, new Color(0.4f, 0.4f, 0.45f));
				_content.AddChild(UiKit.Btn("Ficar offline", dm.GoOffline, new Color(0.45f, 0.46f, 0.5f), 18));
				AddLastResult(dm);
				break;
			}
			case DeliveryStage.Offer:
			{
				var o = dm.Current;
				CardBox(out var v, new Color(1f, 0.97f, 0.88f));
				v.AddChild(Dark("NOVO PEDIDO", 22, UiKit.Brand));
				v.AddChild(Dark(GameData.Money(o.Pay), 38, new Color(0.1f, 0.5f, 0.2f)));
				v.AddChild(Dark($"Restaurante: {o.Restaurant.Name}", 19));
				v.AddChild(Dark($"Até o restaurante: {GameData.Km(o.DistToRestaurant)}", 17, new Color(0.35f, 0.35f, 0.4f)));
				v.AddChild(Dark($"Entrega: {GameData.Km(o.DistDelivery)}  -  {o.Customer.Address}", 17, new Color(0.35f, 0.35f, 0.4f)));
				v.AddChild(Dark($"Pedido: {o.Food}", 17, new Color(0.35f, 0.35f, 0.4f)));
				v.AddChild(Dark($"Tempo estimado: {DeliveryManager.FormatTime(o.ExpectedTime)}", 17, new Color(0.35f, 0.35f, 0.4f)));
				var bar = new ProgressBar { MaxValue = DeliveryManager.OfferTimeout, ShowPercentage = false, CustomMinimumSize = new Vector2(0, 12) };
				bar.AddThemeStyleboxOverride("fill", UiKit.Box(UiKit.Brand, 6, 0));
				v.AddChild(bar);
				_tick = () => bar.Value = dm.Timer;
				var h = UiKit.HBox();
				_content.AddChild(h);
				var no = UiKit.Btn("Recusar", dm.Decline, UiKit.Danger, 22, new Vector2(0, 70));
				var yes = UiKit.Btn("Aceitar", () => { dm.Accept(); }, UiKit.Ok, 22, new Vector2(0, 70));
				no.SizeFlagsHorizontal = yes.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill;
				h.AddChild(no);
				h.AddChild(yes);
				Text("Entregas rápidas aumentam a chance de gorjeta!", 16, new Color(0.4f, 0.4f, 0.45f));
				break;
			}
			default:
			{
				var o = dm.Current;
				bool pickup = dm.Stage is DeliveryStage.ToRestaurant or DeliveryStage.PickingUp;
				CardBox(out var v);
				v.AddChild(Dark($"Pedido #{o.Id} - {GameData.Money(o.Pay)}", 20, UiKit.Brand));
				v.AddChild(Dark((pickup ? "> " : "OK ") + $"1. Retirar: {o.Restaurant.Name}", 18, pickup ? Colors.Black : new Color(0.5f, 0.5f, 0.55f)));
				v.AddChild(Dark((pickup ? "   " : "> ") + $"2. Entregar: {o.Customer.Name}, {o.Customer.Address}", 18, pickup ? new Color(0.5f, 0.5f, 0.55f) : Colors.Black));
				v.AddChild(Dark($"Pedido: {o.Food}", 16, new Color(0.4f, 0.4f, 0.45f)));
				var dist = Dark("", 22, new Color(0.1f, 0.35f, 0.7f));
				var time = Dark("", 17, new Color(0.35f, 0.35f, 0.4f));
				v.AddChild(dist);
				v.AddChild(time);
				_tick = () =>
				{
					dist.Text = dm.Stage is DeliveryStage.PickingUp ? "Retirando..." : dm.Stage is DeliveryStage.DroppingOff ? "Entregando..." : $"Faltam {GameData.Km(dm.RouteLength)}";
					time.Text = $"Tempo: {DeliveryManager.FormatTime(dm.Elapsed)} / previsto {DeliveryManager.FormatTime(o.ExpectedTime)}";
					time.AddThemeColorOverride("font_color", dm.Elapsed > o.ExpectedTime ? UiKit.Danger : new Color(0.35f, 0.35f, 0.4f));
				};
				if (o.Damaged) v.AddChild(Dark("Atenção: o pedido foi danificado numa queda.", 16, UiKit.Danger));
				Text("Siga as setas azuis no chão ou a linha no minimapa. Pare dentro do círculo para " + (pickup ? "retirar." : "entregar."), 16, new Color(0.4f, 0.4f, 0.45f));
				_content.AddChild(UiKit.Btn("Cancelar entrega", dm.CancelCurrent, new Color(0.45f, 0.46f, 0.5f), 16));
				break;
			}
		}
	}

	private void AddLastResult(DeliveryManager dm)
	{
		if (string.IsNullOrEmpty(dm.LastResult)) return;
		CardBox(out var v, new Color(0.9f, 1f, 0.92f));
		v.AddChild(Dark("Última entrega", 18, new Color(0.1f, 0.5f, 0.2f)));
		v.AddChild(Dark(dm.LastResult, 16));
	}

	private void BuildWallet()
	{
		_title.Text = "Carteira";
		var gs = GameState.I;
		CardBox(out var v);
		v.AddChild(Dark("Saldo disponível", 17, new Color(0.4f, 0.4f, 0.45f)));
		v.AddChild(Dark(GameData.Money(gs.Money), 36, gs.Money < 0 ? UiKit.Danger : new Color(0.1f, 0.5f, 0.2f)));
		CardBox(out var s);
		s.AddChild(Dark($"Entregas feitas: {gs.Deliveries}", 18));
		s.AddChild(Dark($"Total ganho: {GameData.Money(gs.TotalEarned)}", 18));
		s.AddChild(Dark($"Gorjetas: {GameData.Money(gs.TotalTips)}", 18));
		s.AddChild(Dark($"Avaliação média: {gs.Rating:0.0} ({UiKit.Stars(gs.Rating)})", 18));
		s.AddChild(Dark($"Multas: {gs.Fines} ({GameData.Money(gs.FinesPaid)})", 18, gs.Fines > 0 ? UiKit.Danger : null));
		s.AddChild(Dark($"CNH categoria A: {(gs.HasCnh ? "sim" : "não")}", 18));
	}

	private void BuildGarage()
	{
		_title.Text = "Garagem";
		var gs = GameState.I;
		Text("Escolha o veículo. Ele aparece ao seu lado.", 17, new Color(0.4f, 0.4f, 0.45f));
		foreach (var id in gs.OwnedVehicles)
		{
			var def = GameData.GetVehicle(id);
			if (def == null) continue;
			CardBox(out var v, id == gs.CurrentVehicle ? new Color(0.9f, 0.95f, 1f) : Colors.White);
			v.AddChild(Dark(def.Name + (id == gs.CurrentVehicle ? "  (em uso)" : ""), 20));
			v.AddChild(Dark($"Condição: {Mathf.RoundToInt(gs.GetHealth(id))}%  -  até {def.MaxSpeedKmh:0} km/h" + (def.RequiresCnh ? "  -  exige CNH" : ""), 16, new Color(0.35f, 0.35f, 0.4f)));
			string vid = id;
			v.AddChild(UiKit.Btn(id == gs.CurrentVehicle ? "Chamar aqui" : "Usar este", () =>
			{
				Game.UseVehicle(vid);
				Rebuild();
			}, new Color(0.2f, 0.35f, 0.7f), 17));
		}
	}

	private void BuildSettings()
	{
		_title.Text = "Ajustes";
		var gs = GameState.I;
		_content.AddChild(UiKit.Btn("Salvar agora", () => { gs.Save(); gs.Notify("Jogo salvo."); }, new Color(0.2f, 0.35f, 0.7f), 20));
		_content.AddChild(UiKit.Btn("Alternar câmera 1ª / 3ª pessoa", () => Player.Instance?.Cam.ToggleMode(), new Color(0.35f, 0.36f, 0.4f), 18));
		Text("O jogo salva sozinho a cada 30 segundos, ao concluir entregas, nas compras e ao sair do app.", 16, new Color(0.4f, 0.4f, 0.45f));
		_content.AddChild(UiKit.Btn("Voltar ao menu principal", () => { gs.Save(); Game.ExitToMenu(); }, UiKit.Danger, 18));
		Text("Controles no PC: WASD move, Shift corre, Espaço freia, F monta/desce, E entra, C câmera, Tab celular.", 15, new Color(0.45f, 0.45f, 0.5f));
	}
}
