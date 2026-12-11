using Godot;

namespace EntregadorBR;

/// <summary>Cena raiz: troca entre menu, criação de personagem e o jogo.</summary>
public partial class Main : Node
{
	private Node _current;

	public override void _Ready()
	{
		InputSetup.Ensure();
		GetTree().Root.Theme = UiKit.Theme();
		ShowMenu();
	}

	private void Swap(Node next)
	{
		_current?.QueueFree();
		_current = next;
		AddChild(next);
	}

	public void ShowMenu()
	{
		GameState.I.AutoSaveEnabled = false;
		Swap(new MainMenu { Main = this });
	}

	public void NewGame()
	{
		Swap(CharacterCreator.Make(true, (name, look) =>
		{
			GameState.I.NewGame(name, look);
			StartGame(true);
		}, ShowMenu));
	}

	public void Continue()
	{
		GameState.I.Load();
		StartGame(false);
	}

	private async void StartGame(bool fresh)
	{
		var loading = new Control { Theme = UiKit.Theme() };
		loading.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect);
		var bg = new ColorRect { Color = new Color(0.07f, 0.08f, 0.1f) };
		bg.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect);
		loading.AddChild(bg);
		var l = UiKit.Lbl("Carregando a cidade...", 32, Colors.White, HorizontalAlignment.Center);
		l.SetAnchorsPreset(Control.LayoutPreset.Center);
		UiKit.Anchor(l, Control.LayoutPreset.Center, new Vector2(-300, -30), new Vector2(600, 60));
		loading.AddChild(l);
		Swap(loading);
		await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
		await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
		Swap(new Game { Main = this, Fresh = fresh, Name = "Game" });
	}

	public override void _Notification(int what)
	{
		if (what == NotificationWMGoBackRequest && _current is Game g)
			g.OnBackPressed();
	}
}

/// <summary>Cria as ações de teclado (para testar no PC).</summary>
public static class InputSetup
{
	public static void Ensure()
	{
		Add("move_left", Key.A, Key.Left);
		Add("move_right", Key.D, Key.Right);
		Add("move_forward", Key.W, Key.Up);
		Add("move_back", Key.S, Key.Down);
		Add("run", Key.Shift);
		Add("brake", Key.Space);
		Add("mount", Key.F);
		Add("interact", Key.E);
		Add("camera", Key.C);
		Add("phone", Key.Tab, Key.P);
	}

	private static void Add(string action, params Key[] keys)
	{
		if (InputMap.HasAction(action)) return;
		InputMap.AddAction(action, 0.2f);
		foreach (var k in keys)
			InputMap.ActionAddEvent(action, new InputEventKey { PhysicalKeycode = k });
	}
}
