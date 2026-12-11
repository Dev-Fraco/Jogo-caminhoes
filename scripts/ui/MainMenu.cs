using Godot;

namespace EntregadorBR;

/// <summary>Menu principal.</summary>
public partial class MainMenu : Control
{
	public Main Main;
	private PanelContainer _info;

	public override void _Ready()
	{
		Theme = UiKit.Theme();
		SetAnchorsAndOffsetsPreset(LayoutPreset.FullRect);
		var grad = new Gradient();
		grad.SetColor(0, new Color(0.55f, 0.07f, 0.07f));
		grad.SetColor(1, new Color(0.08f, 0.08f, 0.12f));
		var bg = new TextureRect
		{
			Texture = new GradientTexture2D { Gradient = grad, FillFrom = new Vector2(0, 0), FillTo = new Vector2(1, 1), Width = 64, Height = 64 },
			ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize,
			StretchMode = TextureRect.StretchModeEnum.Scale,
		};
		bg.SetAnchorsAndOffsetsPreset(LayoutPreset.FullRect);
		AddChild(bg);

		var col = UiKit.VBox(14);
		UiKit.Anchor(col, LayoutPreset.CenterLeft, new Vector2(80, -300), new Vector2(520, 600));
		AddChild(col);
		col.AddChild(UiKit.Lbl("ENTREGADOR BR", 56, Colors.White, HorizontalAlignment.Left, false));
		col.AddChild(UiKit.Lbl("Entregas pelas ruas de uma cidade brasileira", 22, new Color(1, 0.85f, 0.7f)));
		col.AddChild(UiKit.Spacer(20));

		var gs = GameState.I;
		if (gs.HasSave)
		{
			gs.Load();
			col.AddChild(UiKit.Btn($"Continuar ({gs.PlayerName} - {GameData.Money(gs.Money)})", () => Main.Continue(), UiKit.Ok, 24, new Vector2(0, 72)));
		}
		col.AddChild(UiKit.Btn("Novo jogo", OnNewGame, UiKit.Brand, 24, new Vector2(0, 72)));
		col.AddChild(UiKit.Btn("Como jogar", () => ShowInfo(HowTo), new Color(0.25f, 0.26f, 0.32f), 22, new Vector2(0, 60)));
		col.AddChild(UiKit.Btn("Créditos", () => ShowInfo(Credits), new Color(0.25f, 0.26f, 0.32f), 22, new Vector2(0, 60)));

		_info = UiKit.Panel(new Color(0.06f, 0.07f, 0.09f, 0.94f), 18, 20);
		UiKit.Anchor(_info, LayoutPreset.CenterRight, new Vector2(-640, -300), new Vector2(580, 600));
		_info.Visible = false;
		AddChild(_info);
	}

	private bool _confirmNew;

	private void OnNewGame()
	{
		if (GameState.I.HasSave && !_confirmNew)
		{
			_confirmNew = true;
			ShowInfo("Começar um novo jogo apaga o progresso salvo.\n\nToque em \"Novo jogo\" de novo para confirmar.");
			return;
		}
		Main.NewGame();
	}

	private void ShowInfo(string text)
	{
		foreach (var c in _info.GetChildren()) c.QueueFree();
		var scroll = new ScrollContainer { HorizontalScrollMode = ScrollContainer.ScrollMode.Disabled };
		_info.AddChild(scroll);
		var v = UiKit.VBox(10);
		v.SizeFlagsHorizontal = SizeFlags.ExpandFill;
		scroll.AddChild(v);
		v.AddChild(UiKit.Lbl(text, 19, new Color(0.9f, 0.9f, 0.92f)));
		v.AddChild(UiKit.Btn("Fechar", () => _info.Visible = false, new Color(0.3f, 0.31f, 0.36f), 18));
		_info.Visible = true;
	}

	private const string HowTo =
		"COMO JOGAR\n\n" +
		"- Joystick (esquerda): andar / acelerar, frear e virar.\n" +
		"- Arraste o dedo no resto da tela para girar a câmera.\n" +
		"- Montar/Descer: suba no seu veículo quando estiver perto dele.\n" +
		"- Celular: abra o app Entrega Já e fique ONLINE.\n" +
		"- Quando chegar um pedido, aceite ou recuse. Recusou? Espere o próximo.\n" +
		"- Siga as setas azuis até o restaurante, pare no círculo amarelo para retirar.\n" +
		"- Depois leve até o cliente (círculo verde). Quanto mais rápido, maior a chance de gorjeta.\n" +
		"- Lojas: Pedal Brasil (bikes), Moto Center (motos), Autoescola (CNH) e Oficina do Zé (conserto).\n" +
		"- Motos exigem CNH categoria A.\n" +
		"- Semáforos funcionam: avançar o vermelho perto da polícia dá multa. Atropelar pedestres também!\n" +
		"- Batidas fortes derrubam você e danificam o veículo.\n" +
		"- O jogo salva sozinho.";

	private const string Credits =
		"CRÉDITOS\n\n" +
		"Feito com Godot Engine 4.8 (C#).\n\n" +
		"Modelos 3D usados para aprendizagem:\n" +
		"- Personagem: avatar Ready Player Me (exemplos do three.js).\n" +
		"- Animações e personagem Michelle: Mixamo (exemplos do three.js).\n" +
		"- Bicicleta: CarbonFrameBike (exemplos do three.js).\n" +
		"- Moto: Kenney Starter Kit Racing (CC0).\n" +
		"- Prédios, carros e postes: KayKit City Builder Bits, Kay Lousberg (CC0).\n\n" +
		"Veja o arquivo CREDITS.md no repositório para os links e licenças.";
}
