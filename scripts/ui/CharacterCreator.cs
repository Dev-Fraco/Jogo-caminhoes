using Godot;
using System;

namespace EntregadorBR;

/// <summary>
/// Tela de criação/edição do personagem: nome, tom de pele, roupas, acessório,
/// barba, altura e cor da bag. Mostra uma prévia 3D que pode ser girada com o dedo.
/// </summary>
public partial class CharacterCreator : Control
{
	public bool NewGame = true;
	public Action<string, Appearance> Done;
	public Action Cancelled;

	private Appearance _look;
	private string _name;
	private Humanoid _preview;
	private Node3D _turntable;
	private LineEdit _nameEdit;
	private VBoxContainer _options;
	private bool _dragging;

	public static CharacterCreator Make(bool newGame, Action<string, Appearance> done, Action cancelled)
	{
		var c = new CharacterCreator { NewGame = newGame, Done = done, Cancelled = cancelled };
		var gs = GameState.I;
		c._look = newGame ? new Appearance() : gs.Look.Clone();
		c._name = newGame ? "" : gs.PlayerName;
		return c;
	}

	public override void _Ready()
	{
		Theme = UiKit.Theme();
		SetAnchorsAndOffsetsPreset(LayoutPreset.FullRect);
		var bg = new ColorRect { Color = new Color(0.07f, 0.08f, 0.1f) };
		bg.SetAnchorsAndOffsetsPreset(LayoutPreset.FullRect);
		AddChild(bg);

		var row = UiKit.HBox(0);
		row.SetAnchorsAndOffsetsPreset(LayoutPreset.FullRect);
		AddChild(row);

		// --- Prévia 3D
		var vpc = new SubViewportContainer { Stretch = true, SizeFlagsHorizontal = SizeFlags.ExpandFill, SizeFlagsStretchRatio = 1.0f };
		row.AddChild(vpc);
		var vp = new SubViewport { OwnWorld3D = true, Msaa3D = Viewport.Msaa.Msaa2X, HandleInputLocally = false };
		vpc.AddChild(vp);
		BuildPreviewScene(vp);
		vpc.GuiInput += OnPreviewInput;

		// --- Painel de opções
		var panel = UiKit.Panel(new Color(0.11f, 0.12f, 0.15f), 0, 20);
		panel.SizeFlagsHorizontal = SizeFlags.ExpandFill;
		panel.SizeFlagsStretchRatio = 1.15f;
		row.AddChild(panel);
		var col = UiKit.VBox(10);
		panel.AddChild(col);
		col.AddChild(UiKit.Lbl(NewGame ? "Crie seu entregador" : "Guarda-roupa", 32));
		var scroll = new ScrollContainer { SizeFlagsVertical = SizeFlags.ExpandFill, HorizontalScrollMode = ScrollContainer.ScrollMode.Disabled };
		col.AddChild(scroll);
		_options = UiKit.VBox(12);
		_options.SizeFlagsHorizontal = SizeFlags.ExpandFill;
		scroll.AddChild(_options);
		BuildOptions();

		var buttons = UiKit.HBox(12);
		col.AddChild(buttons);
		var rnd = UiKit.Btn("Aleatório", Randomize, new Color(0.35f, 0.36f, 0.42f), 20, new Vector2(0, 60));
		var back = UiKit.Btn(NewGame ? "Voltar" : "Cancelar", () => Cancelled?.Invoke(), new Color(0.35f, 0.36f, 0.42f), 20, new Vector2(0, 60));
		var ok = UiKit.Btn(NewGame ? "Começar a trabalhar!" : "Salvar visual", Confirm, UiKit.Ok, 22, new Vector2(0, 60));
		rnd.SizeFlagsHorizontal = back.SizeFlagsHorizontal = SizeFlags.ExpandFill;
		ok.SizeFlagsHorizontal = SizeFlags.ExpandFill;
		ok.SizeFlagsStretchRatio = 1.6f;
		buttons.AddChild(back);
		buttons.AddChild(rnd);
		buttons.AddChild(ok);
	}

	private void BuildPreviewScene(SubViewport vp)
	{
		var root = new Node3D();
		vp.AddChild(root);
		var env = new Godot.Environment
		{
			BackgroundMode = Godot.Environment.BGMode.Color,
			BackgroundColor = new Color(0.16f, 0.18f, 0.22f),
			AmbientLightSource = Godot.Environment.AmbientSource.Color,
			AmbientLightColor = new Color(0.75f, 0.78f, 0.85f),
			AmbientLightEnergy = 0.55f,
			TonemapMode = Godot.Environment.ToneMapper.Filmic,
		};
		root.AddChild(new WorldEnvironment { Environment = env });
		root.AddChild(new DirectionalLight3D { RotationDegrees = new Vector3(-35, 35, 0), LightEnergy = 1.3f, ShadowEnabled = true });
		root.AddChild(new OmniLight3D { Position = new Vector3(-2, 2.2f, 1.5f), LightColor = new Color(0.6f, 0.75f, 1f), LightEnergy = 1.2f, OmniRange = 6 });
		root.AddChild(new MeshInstance3D
		{
			Mesh = new CylinderMesh { TopRadius = 1.1f, BottomRadius = 1.15f, Height = 0.1f, RadialSegments = 48 },
			MaterialOverride = ModelUtil.Mat(new Color(0.25f, 0.27f, 0.32f), 0.6f),
			Position = new Vector3(0, -0.05f, 0),
		});
		_turntable = new Node3D();
		root.AddChild(_turntable);
		_preview = Humanoid.Create(Humanoid.AvatarModel);
		_turntable.AddChild(_preview);
		_preview.RotationDegrees = new Vector3(0, 180, 0); // de frente para a câmera
		_preview.SetBag(true);
		_preview.ApplyAppearance(_look);
		var cam = new Camera3D { Position = new Vector3(0, 1.15f, 3.6f), Fov = 40 };
		root.AddChild(cam);
		cam.LookAt(new Vector3(0, 0.95f, 0));
	}

	private void OnPreviewInput(InputEvent e)
	{
		if (e is InputEventScreenTouch t) _dragging = t.Pressed;
		else if (e is InputEventMouseButton mb && mb.ButtonIndex == MouseButton.Left) _dragging = mb.Pressed;
		else if (e is InputEventScreenDrag d) _turntable.RotateY(d.Relative.X * 0.01f);
		else if (e is InputEventMouseMotion mm && _dragging) _turntable.RotateY(mm.Relative.X * 0.01f);
	}

	public override void _Process(double delta)
	{
		if (!_dragging && _turntable != null) _turntable.RotateY((float)delta * 0.25f);
	}

	private void Section(string title) => _options.AddChild(UiKit.Lbl(title, 20, UiKit.Muted));

	private void ColorRow(Color[] colors, Func<Color> get, Action<Color> set)
	{
		var flow = new HFlowContainer();
		flow.AddThemeConstantOverride("h_separation", 8);
		flow.AddThemeConstantOverride("v_separation", 8);
		_options.AddChild(flow);
		foreach (var c in colors)
		{
			var color = c;
			flow.AddChild(UiKit.Swatch(color, get().IsEqualApprox(color), () =>
			{
				set(color);
				Refresh();
			}));
		}
	}

	private void ChoiceRow(string[] names, Func<int> get, Action<int> set)
	{
		var h = UiKit.HBox(8);
		_options.AddChild(h);
		for (int k = 0; k < names.Length; k++)
		{
			int idx = k;
			var b = UiKit.Btn(names[k], () => { set(idx); Refresh(); }, get() == k ? UiKit.Brand : new Color(0.25f, 0.26f, 0.3f), 18);
			b.SizeFlagsHorizontal = SizeFlags.ExpandFill;
			h.AddChild(b);
		}
	}

	private void BuildOptions()
	{
		foreach (var c in _options.GetChildren()) c.QueueFree();
		Section("Nome");
		_nameEdit = new LineEdit { Text = _name, PlaceholderText = "Digite seu nome", MaxLength = 18, CustomMinimumSize = new Vector2(0, 54) };
		_nameEdit.TextChanged += t => _name = t;
		_options.AddChild(_nameEdit);

		Section("Tom de pele");
		ColorRow(GameData.SkinTones, () => _look.Skin, c => _look.Skin = c);
		Section("Camisa");
		ColorRow(GameData.ClothColors, () => _look.Top, c => _look.Top = c);
		Section("Calça");
		ColorRow(GameData.ClothColors, () => _look.Bottom, c => _look.Bottom = c);
		Section("Sapatos");
		ColorRow(GameData.ClothColors, () => _look.Shoes, c => _look.Shoes = c);
		Section("Acessório na cabeça");
		ChoiceRow(GameData.HatNames, () => _look.Hat, v => _look.Hat = v);
		if (_look.Hat > 0)
		{
			Section("Cor do acessório");
			ColorRow(GameData.ClothColors, () => _look.HatColor, c => _look.HatColor = c);
		}
		Section("Barba");
		ChoiceRow(new[] { "Sem barba", "Com barba" }, () => _look.Beard ? 1 : 0, v => _look.Beard = v == 1);
		Section("Cor da bag de entrega");
		ColorRow(new[] { new Color(0.85f, 0.1f, 0.1f), new Color(0.95f, 0.5f, 0.05f), new Color(0.1f, 0.6f, 0.3f), new Color(0.15f, 0.3f, 0.8f), new Color(0.1f, 0.1f, 0.12f) },
			() => _look.BagColor, c => _look.BagColor = c);
		Section($"Altura: {Mathf.RoundToInt(175 * _look.Height)} cm");
		var slider = new HSlider { MinValue = 0.92, MaxValue = 1.08, Step = 0.01, Value = _look.Height, CustomMinimumSize = new Vector2(0, 40) };
		slider.ValueChanged += v => { _look.Height = (float)v; _preview.ApplyAppearance(_look); };
		slider.DragEnded += _ => BuildOptions();
		_options.AddChild(slider);
	}

	private void Refresh()
	{
		_preview.ApplyAppearance(_look);
		BuildOptions();
	}

	private void Randomize()
	{
		var rng = new RandomNumberGenerator();
		rng.Randomize();
		var bag = _look.BagColor;
		_look = Appearance.Random(rng);
		_look.BagColor = bag;
		Refresh();
	}

	private void Confirm()
	{
		string n = (_name ?? "").Trim();
		if (n.Length == 0)
		{
			_nameEdit.PlaceholderText = "Digite um nome para continuar";
			_nameEdit.GrabFocus();
			return;
		}
		Done?.Invoke(n, _look);
	}
}
