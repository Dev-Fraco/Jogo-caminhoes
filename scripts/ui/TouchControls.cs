using Godot;
using System;

namespace EntregadorBR;

/// <summary>
/// Joystick virtual com suporte a multitoque (lê InputEventScreenTouch/Drag direto,
/// então funciona junto com os botões e com o arrasto da câmera).
/// </summary>
public partial class VirtualJoystick : Control
{
	public float Radius = 95f;
	private int _index = -1;
	private Vector2 _center;
	private Vector2 _knob;

	public override void _Ready()
	{
		MouseFilter = MouseFilterEnum.Ignore;
		_center = Size * 0.5f;
	}

	public override void _Input(InputEvent e)
	{
		if (!IsVisibleInTree()) return;
		if (e is InputEventScreenTouch t)
		{
			if (t.Pressed && _index == -1 && GetGlobalRect().HasPoint(t.Position))
			{
				_index = t.Index;
				TouchInput.JoystickTouchIndex = t.Index;
				// O centro do joystick vai para onde o dedo tocou (mais confortável).
				_center = (t.Position - GlobalPosition).Clamp(new Vector2(Radius, Radius), Size - new Vector2(Radius, Radius));
				Update(t.Position);
				GetViewport().SetInputAsHandled();
			}
			else if (!t.Pressed && t.Index == _index)
			{
				Release();
				GetViewport().SetInputAsHandled();
			}
		}
		else if (e is InputEventScreenDrag d && d.Index == _index)
		{
			Update(d.Position);
			GetViewport().SetInputAsHandled();
		}
	}

	private void Update(Vector2 globalPos)
	{
		var local = globalPos - GlobalPosition - _center;
		if (local.Length() > Radius) local = local.Normalized() * Radius;
		_knob = local;
		var v = local / Radius;
		// Zona morta pequena.
		TouchInput.Move = v.Length() < 0.12f ? Vector2.Zero : v;
		QueueRedraw();
	}

	public void Release()
	{
		_index = -1;
		TouchInput.JoystickTouchIndex = -1;
		TouchInput.Move = Vector2.Zero;
		_knob = Vector2.Zero;
		_center = Size * 0.5f;
		QueueRedraw();
	}

	public override void _Notification(int what)
	{
		if (what == NotificationResized && _index == -1) _center = Size * 0.5f;
		if (what == NotificationVisibilityChanged && !IsVisibleInTree()) Release();
	}

	public override void _Draw()
	{
		DrawCircle(_center, Radius + 8, new Color(0, 0, 0, 0.22f));
		DrawArc(_center, Radius + 8, 0, Mathf.Tau, 48, new Color(1, 1, 1, 0.35f), 3f, true);
		DrawCircle(_center + _knob, 42, new Color(1, 1, 1, _index >= 0 ? 0.75f : 0.45f));
	}
}

/// <summary>Botão redondo de toque com multitoque (pressionar e segurar).</summary>
public partial class TouchButton : Control
{
	public string Text = "";
	public Color Color = new(0.15f, 0.16f, 0.2f, 0.7f);
	public bool Held { get; private set; }
	public event Action Pressed;
	public event Action Released;
	public int FontSize = 20;
	private int _index = -1;

	public static TouchButton Make(string text, Color color, float size = 96)
	{
		return new TouchButton { Text = text, Color = color, CustomMinimumSize = new Vector2(size, size), Size = new Vector2(size, size) };
	}

	public override void _Ready() => MouseFilter = MouseFilterEnum.Ignore;

	public override void _Input(InputEvent e)
	{
		if (!IsVisibleInTree()) return;
		if (e is InputEventScreenTouch t)
		{
			var r = Size.X * 0.5f;
			bool inside = (t.Position - (GlobalPosition + Size * 0.5f)).Length() <= r + 6;
			if (t.Pressed && _index == -1 && inside)
			{
				_index = t.Index;
				Held = true;
				Pressed?.Invoke();
				QueueRedraw();
				GetViewport().SetInputAsHandled();
			}
			else if (!t.Pressed && t.Index == _index)
			{
				_index = -1;
				Held = false;
				Released?.Invoke();
				QueueRedraw();
				GetViewport().SetInputAsHandled();
			}
		}
		else if (e is InputEventScreenDrag d && d.Index == _index)
		{
			GetViewport().SetInputAsHandled();
		}
	}

	public override void _Notification(int what)
	{
		if (what == NotificationVisibilityChanged && !IsVisibleInTree() && Held)
		{
			Held = false;
			_index = -1;
			Released?.Invoke();
		}
	}

	public void SetText(string t)
	{
		if (Text == t) return;
		Text = t;
		QueueRedraw();
	}

	public override void _Draw()
	{
		var c = Size * 0.5f;
		float r = Size.X * 0.5f;
		DrawCircle(c, r, Held ? Color.Lightened(0.25f) : Color);
		DrawArc(c, r - 1, 0, Mathf.Tau, 40, new Color(1, 1, 1, 0.45f), 2.5f, true);
		var font = ThemeDB.FallbackFont;
		var lines = Text.Split('\n');
		float lineH = FontSize * 1.1f;
		float y0 = c.Y - (lines.Length - 1) * lineH * 0.5f + FontSize * 0.35f;
		for (int k = 0; k < lines.Length; k++)
		{
			var size = font.GetStringSize(lines[k], HorizontalAlignment.Center, -1, FontSize);
			DrawString(font, new Vector2(c.X - size.X * 0.5f, y0 + k * lineH), lines[k], HorizontalAlignment.Left, -1, FontSize, Colors.White);
		}
	}
}
