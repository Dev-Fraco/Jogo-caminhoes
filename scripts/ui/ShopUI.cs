using Godot;
using System;
using System.Collections.Generic;

namespace EntregadorBR;

/// <summary>Telas das lojas: bicicletaria, concessionária de motos, autoescola (prova da CNH), oficina e casa.</summary>
public partial class ShopUI : CanvasLayer
{
	public Game Game;
	public bool IsOpen => _overlay.Visible;

	private Control _overlay;
	private VBoxContainer _body;
	private Label _title, _subtitle, _money;
	private Poi _poi;
	private int _quizIndex, _quizCorrect;
	private List<GameData.QuizQuestion> _quiz;

	public override void _Ready()
	{
		Layer = 30;
		_overlay = new Control { Theme = UiKit.Theme(), Visible = false };
		_overlay.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect);
		AddChild(_overlay);
		var dim = new ColorRect { Color = new Color(0, 0, 0, 0.55f) };
		dim.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect);
		_overlay.AddChild(dim);

		var panel = UiKit.Panel(new Color(0.1f, 0.11f, 0.13f, 0.98f), 22, 20);
		UiKit.Anchor(panel, Control.LayoutPreset.Center, new Vector2(-430, -320), new Vector2(860, 640));
		_overlay.AddChild(panel);
		var col = UiKit.VBox(10);
		panel.AddChild(col);
		var head = UiKit.HBox();
		col.AddChild(head);
		var titles = UiKit.VBox(2);
		titles.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill;
		head.AddChild(titles);
		_title = UiKit.Lbl("", 32, Colors.White);
		_subtitle = UiKit.Lbl("", 18, UiKit.Muted);
		titles.AddChild(_title);
		titles.AddChild(_subtitle);
		_money = UiKit.Lbl("", 24, new Color(0.45f, 1f, 0.55f));
		head.AddChild(_money);
		head.AddChild(UiKit.Btn("Sair", Close, UiKit.Danger, 20, new Vector2(110, 56)));

		var scroll = new ScrollContainer { SizeFlagsVertical = Control.SizeFlags.ExpandFill, HorizontalScrollMode = ScrollContainer.ScrollMode.Disabled };
		col.AddChild(scroll);
		_body = UiKit.VBox(12);
		_body.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill;
		scroll.AddChild(_body);
	}

	public void Open(Poi poi)
	{
		_poi = poi;
		_overlay.Visible = true;
		Game.Hud.SetTouchVisible(false);
		Game.Phone.Close();
		Rebuild();
	}

	public void Close()
	{
		_overlay.Visible = false;
		Game.Hud.SetTouchVisible(true);
	}

	private void Clear()
	{
		foreach (var c in _body.GetChildren()) c.QueueFree();
		_money.Text = GameData.Money(GameState.I.Money);
	}

	private void Rebuild()
	{
		Clear();
		_title.Text = _poi.Name;
		switch (_poi.Kind)
		{
			case PoiKind.BikeShop:
				_subtitle.Text = "Bicicletas para começar a entregar sem CNH";
				BuildVehicleList(VehicleKind.Bicycle, VehicleKind.EBike);
				break;
			case PoiKind.MotoShop:
				_subtitle.Text = "Motos de entrega - exigem CNH categoria A";
				BuildVehicleList(VehicleKind.Moto125, VehicleKind.Moto160);
				break;
			case PoiKind.DrivingSchool:
				_subtitle.Text = "Tire sua CNH categoria A para pilotar motos";
				BuildDrivingSchool();
				break;
			case PoiKind.Workshop:
				_subtitle.Text = "Conserto e recarga de bateria";
				BuildWorkshop();
				break;
			case PoiKind.Home:
				_subtitle.Text = "Seu cantinho";
				BuildHome();
				break;
		}
	}

	private PanelContainer Card(out VBoxContainer v)
	{
		var p = UiKit.Panel(UiKit.Card, 16, 16);
		v = UiKit.VBox(6);
		p.AddChild(v);
		_body.AddChild(p);
		return p;
	}

	private void BuildVehicleList(params VehicleKind[] kinds)
	{
		var gs = GameState.I;
		foreach (var def in GameData.Vehicles)
		{
			if (Array.IndexOf(kinds, def.Kind) < 0) continue;
			Card(out var v);
			var row = UiKit.HBox(16);
			v.AddChild(row);
			var info = UiKit.VBox(4);
			info.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill;
			row.AddChild(info);
			info.AddChild(UiKit.Lbl(def.Name, 26));
			info.AddChild(UiKit.Lbl(def.Description, 17, UiKit.Muted));
			info.AddChild(UiKit.Lbl($"Velocidade máx.: {def.MaxSpeedKmh:0} km/h   Aceleração: {def.Acceleration:0.0} m/s²", 16, UiKit.Muted));
			bool owned = gs.OwnedVehicles.Contains(def.Id);
			var right = UiKit.VBox(6);
			row.AddChild(right);
			right.AddChild(UiKit.Lbl(GameData.Money(def.Price), 26, UiKit.Accent, HorizontalAlignment.Right));
			if (owned)
			{
				right.AddChild(UiKit.Btn(def.Id == gs.CurrentVehicle ? "Em uso" : "Usar", () => { Game.UseVehicle(def.Id, _poi); Close(); }, UiKit.Ok, 20, new Vector2(170, 56)));
			}
			else
			{
				var buy = UiKit.Btn("Comprar", () => Buy(def), UiKit.Brand, 20, new Vector2(170, 56));
				buy.Disabled = gs.Money < def.Price;
				right.AddChild(buy);
				if (def.RequiresCnh && !gs.HasCnh)
					right.AddChild(UiKit.Lbl("Precisa de CNH", 15, UiKit.Danger, HorizontalAlignment.Right));
			}
		}
	}

	private void Buy(VehicleDef def)
	{
		var gs = GameState.I;
		if (!gs.Spend(def.Price))
		{
			gs.Notify("Saldo insuficiente.");
			return;
		}
		gs.OwnedVehicles.Add(def.Id);
		gs.SetHealth(def.Id, 100);
		gs.Notify($"Parabéns! Você comprou: {def.Name}.");
		Game.UseVehicle(def.Id, _poi);
		gs.Save();
		Close();
		if (def.RequiresCnh && !gs.HasCnh)
			gs.Notify("Lembre-se: para pilotar moto você precisa da CNH (Autoescola Via Legal).");
	}

	private void BuildDrivingSchool()
	{
		var gs = GameState.I;
		if (gs.HasCnh)
		{
			Card(out var v);
			v.AddChild(UiKit.Lbl("Você já tem CNH categoria A!", 26, new Color(0.45f, 1f, 0.55f)));
			v.AddChild(UiKit.Lbl("Pilote com responsabilidade: use capacete, respeite os semáforos e os pedestres.", 18, UiKit.Muted));
			return;
		}
		Card(out var c);
		c.AddChild(UiKit.Lbl("Curso + prova teórica", 26));
		c.AddChild(UiKit.Lbl($"Taxa: {GameData.Money(GameData.CnhPrice)} (curso completo). Se reprovar, o reteste custa {GameData.Money(GameData.CnhRetestFee)}.", 18, UiKit.Muted));
		c.AddChild(UiKit.Lbl("A prova tem 5 perguntas sobre leis de trânsito. É preciso acertar pelo menos 4.", 18, UiKit.Muted));
		bool paid = HasPaidCourse;
		int price = paid ? GameData.CnhRetestFee : GameData.CnhPrice;
		var b = UiKit.Btn(paid ? $"Fazer reteste ({GameData.Money(price)})" : $"Pagar e fazer a prova ({GameData.Money(price)})", () =>
		{
			if (!GameState.I.Spend(price)) { GameState.I.Notify("Saldo insuficiente."); return; }
			HasPaidCourse = true;
			StartQuiz();
		}, UiKit.Brand, 22, new Vector2(0, 64));
		b.Disabled = gs.Money < price;
		_body.AddChild(b);
	}

	private static bool HasPaidCourse;

	private void StartQuiz()
	{
		var rng = new RandomNumberGenerator();
		rng.Randomize();
		_quiz = new List<GameData.QuizQuestion>(GameData.CnhQuiz);
		for (int k = _quiz.Count - 1; k > 0; k--)
		{
			int r = rng.RandiRange(0, k);
			(_quiz[k], _quiz[r]) = (_quiz[r], _quiz[k]);
		}
		_quiz = _quiz.GetRange(0, 5);
		_quizIndex = 0;
		_quizCorrect = 0;
		ShowQuestion();
	}

	private void ShowQuestion()
	{
		Clear();
		if (_quizIndex >= _quiz.Count)
		{
			FinishQuiz();
			return;
		}
		var q = _quiz[_quizIndex];
		_body.AddChild(UiKit.Lbl($"Pergunta {_quizIndex + 1} de {_quiz.Count}", 18, UiKit.Muted));
		_body.AddChild(UiKit.Lbl(q.Question, 28));
		for (int k = 0; k < q.Options.Length; k++)
		{
			int choice = k;
			_body.AddChild(UiKit.Btn(q.Options[k], () =>
			{
				if (choice == q.Correct) _quizCorrect++;
				_quizIndex++;
				ShowQuestion();
			}, new Color(0.22f, 0.24f, 0.3f), 22, new Vector2(0, 64)));
		}
	}

	private void FinishQuiz()
	{
		var gs = GameState.I;
		bool pass = _quizCorrect >= 4;
		Card(out var v);
		v.AddChild(UiKit.Lbl(pass ? "APROVADO!" : "Reprovado", 34, pass ? new Color(0.45f, 1f, 0.55f) : UiKit.Danger));
		v.AddChild(UiKit.Lbl($"Você acertou {_quizCorrect} de {_quiz.Count}.", 22));
		if (pass)
		{
			gs.HasCnh = true;
			HasPaidCourse = false;
			gs.Save();
			gs.Notify("Você agora tem CNH categoria A!");
			v.AddChild(UiKit.Lbl("Sua CNH categoria A foi emitida. Agora você pode comprar e pilotar motos.", 18, UiKit.Muted));
		}
		else
		{
			v.AddChild(UiKit.Lbl("Estude as regras e tente de novo pagando o reteste.", 18, UiKit.Muted));
			_body.AddChild(UiKit.Btn("Voltar", Rebuild, UiKit.Brand, 20));
		}
	}

	private void BuildWorkshop()
	{
		var gs = GameState.I;
		foreach (var id in gs.OwnedVehicles)
		{
			var def = GameData.GetVehicle(id);
			if (def == null) continue;
			float health = gs.GetHealth(id);
			int cost = Mathf.CeilToInt((100 - health) * GameData.RepairPricePerPoint);
			Card(out var v);
			var row = UiKit.HBox(16);
			v.AddChild(row);
			var info = UiKit.VBox(4);
			info.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill;
			row.AddChild(info);
			info.AddChild(UiKit.Lbl(def.Name, 24));
			info.AddChild(UiKit.Lbl($"Condição: {Mathf.RoundToInt(health)}%", 18, health < 40 ? UiKit.Danger : UiKit.Muted));
			if (cost > 0)
			{
				string vid = id;
				var b = UiKit.Btn($"Consertar ({GameData.Money(cost)})", () =>
				{
					if (!GameState.I.Spend(cost)) { GameState.I.Notify("Saldo insuficiente."); return; }
					GameState.I.SetHealth(vid, 100);
					GameState.I.Notify($"{def.Name} consertada!");
					GameState.I.Save();
					Rebuild();
				}, UiKit.Brand, 18, new Vector2(240, 56));
				b.Disabled = gs.Money < cost;
				row.AddChild(b);
			}
			else row.AddChild(UiKit.Lbl("Em ótimo estado", 18, new Color(0.45f, 1f, 0.55f)));
		}
		if (gs.OwnedVehicles.Contains("ebike"))
		{
			Card(out var v);
			v.AddChild(UiKit.Lbl($"Bateria da bike elétrica: {Mathf.RoundToInt(gs.EBikeBattery)}%", 22));
			v.AddChild(UiKit.Btn("Recarregar (grátis)", () =>
			{
				GameState.I.EBikeBattery = 100;
				GameState.I.Notify("Bateria carregada!");
				Rebuild();
			}, UiKit.Ok, 18));
		}
	}

	private void BuildHome()
	{
		var gs = GameState.I;
		Card(out var v);
		v.AddChild(UiKit.Lbl($"Bem-vindo de volta, {gs.PlayerName}!", 26));
		v.AddChild(UiKit.Lbl("Aqui você pode mudar o visual do seu personagem e salvar o jogo.", 18, UiKit.Muted));
		_body.AddChild(UiKit.Btn("Trocar roupa e aparência", () => { Close(); Game.OpenWardrobe(); }, new Color(0.2f, 0.35f, 0.7f), 22, new Vector2(0, 64)));
		_body.AddChild(UiKit.Btn("Salvar o jogo", () => { gs.Save(); gs.Notify("Jogo salvo."); }, UiKit.Ok, 22, new Vector2(0, 64)));
		if (gs.Money < 0)
			_body.AddChild(UiKit.Lbl("Você está com saldo negativo por causa de multas. Faça entregas para quitar.", 17, UiKit.Danger));
	}
}
