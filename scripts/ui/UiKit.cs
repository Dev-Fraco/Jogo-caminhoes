using Godot;
using System;

namespace EntregadorBR;

/// <summary>Atalhos para montar a interface em código com um visual consistente.</summary>
public static class UiKit
{
	public static readonly Color Brand = new(0.86f, 0.13f, 0.13f);
	public static readonly Color BrandDark = new(0.55f, 0.06f, 0.06f);
	public static readonly Color Accent = new(0.98f, 0.76f, 0.1f);
	public static readonly Color Ok = new(0.16f, 0.66f, 0.33f);
	public static readonly Color Danger = new(0.82f, 0.18f, 0.16f);
	public static readonly Color Dark = new(0.08f, 0.09f, 0.11f);
	public static readonly Color Card = new(0.14f, 0.15f, 0.18f);
	public static readonly Color Muted = new(0.68f, 0.7f, 0.74f);

	private static Theme _theme;

	public static StyleBoxFlat Box(Color bg, int radius = 14, int pad = 12, Color? border = null, int borderWidth = 0)
	{
		var sb = new StyleBoxFlat
		{
			BgColor = bg,
			ContentMarginLeft = pad, ContentMarginRight = pad, ContentMarginTop = pad * 0.75f, ContentMarginBottom = pad * 0.75f,
		};
		sb.SetCornerRadiusAll(radius);
		if (border.HasValue)
		{
			sb.BorderColor = border.Value;
			sb.SetBorderWidthAll(borderWidth);
		}
		return sb;
	}

	public static Theme Theme()
	{
		if (_theme != null) return _theme;
		var t = new Theme { DefaultFontSize = 24 };
		t.SetStylebox("normal", "Button", Box(new Color(0.22f, 0.23f, 0.27f), 14, 16));
		t.SetStylebox("hover", "Button", Box(new Color(0.28f, 0.29f, 0.34f), 14, 16));
		t.SetStylebox("pressed", "Button", Box(new Color(0.16f, 0.17f, 0.2f), 14, 16));
		t.SetStylebox("disabled", "Button", Box(new Color(0.18f, 0.18f, 0.2f, 0.6f), 14, 16));
		t.SetStylebox("focus", "Button", new StyleBoxEmpty());
		t.SetColor("font_color", "Button", Colors.White);
		t.SetColor("font_disabled_color", "Button", new Color(1, 1, 1, 0.4f));
		t.SetColor("font_color", "Label", Colors.White);
		t.SetStylebox("panel", "PanelContainer", Box(new Color(0.1f, 0.11f, 0.13f, 0.92f), 18, 16));
		t.SetStylebox("normal", "LineEdit", Box(new Color(0.18f, 0.19f, 0.22f), 12, 14, new Color(0.4f, 0.42f, 0.48f), 2));
		t.SetStylebox("focus", "LineEdit", Box(new Color(0.2f, 0.21f, 0.25f), 12, 14, Accent, 2));
		t.SetColor("font_color", "LineEdit", Colors.White);
		t.SetStylebox("background", "ProgressBar", Box(new Color(0.2f, 0.2f, 0.24f), 8, 0));
		t.SetStylebox("fill", "ProgressBar", Box(Accent, 8, 0));
		t.SetStylebox("slider", "HSlider", Box(new Color(0.25f, 0.26f, 0.3f), 6, 4));
		t.SetConstant("separation", "VBoxContainer", 10);
		t.SetConstant("separation", "HBoxContainer", 10);
		_theme = t;
		return t;
	}

	public static Button Btn(string text, Action onPressed, Color? color = null, int fontSize = 0, Vector2? minSize = null)
	{
		var b = new Button { Text = text, FocusMode = Control.FocusModeEnum.None };
		if (color.HasValue)
		{
			b.AddThemeStyleboxOverride("normal", Box(color.Value, 14, 16));
			b.AddThemeStyleboxOverride("hover", Box(color.Value.Lightened(0.12f), 14, 16));
			b.AddThemeStyleboxOverride("pressed", Box(color.Value.Darkened(0.2f), 14, 16));
		}
		if (fontSize > 0) b.AddThemeFontSizeOverride("font_size", fontSize);
		if (minSize.HasValue) b.CustomMinimumSize = minSize.Value;
		if (onPressed != null) b.Pressed += onPressed;
		return b;
	}

	public static Label Lbl(string text, int size = 24, Color? color = null, HorizontalAlignment align = HorizontalAlignment.Left, bool wrap = true)
	{
		var l = new Label { Text = text, HorizontalAlignment = align, AutowrapMode = wrap ? TextServer.AutowrapMode.WordSmart : TextServer.AutowrapMode.Off };
		l.AddThemeFontSizeOverride("font_size", size);
		if (color.HasValue) l.AddThemeColorOverride("font_color", color.Value);
		return l;
	}

	public static PanelContainer Panel(Color bg, int radius = 18, int pad = 16)
	{
		var p = new PanelContainer();
		p.AddThemeStyleboxOverride("panel", Box(bg, radius, pad));
		return p;
	}

	public static VBoxContainer VBox(int sep = 10)
	{
		var v = new VBoxContainer();
		v.AddThemeConstantOverride("separation", sep);
		return v;
	}

	public static HBoxContainer HBox(int sep = 10)
	{
		var h = new HBoxContainer();
		h.AddThemeConstantOverride("separation", sep);
		return h;
	}

	public static Control Spacer(float h = 0, bool expand = false)
	{
		var c = new Control { CustomMinimumSize = new Vector2(0, h) };
		if (expand) c.SizeFlagsVertical = Control.SizeFlags.ExpandFill;
		return c;
	}

	/// <summary>Botão quadrado colorido para escolher cor.</summary>
	public static Button Swatch(Color c, bool selected, Action onPressed, float size = 46)
	{
		var b = new Button { CustomMinimumSize = new Vector2(size, size), FocusMode = Control.FocusModeEnum.None };
		var border = selected ? Colors.White : new Color(0, 0, 0, 0.4f);
		b.AddThemeStyleboxOverride("normal", Box(c, 10, 0, border, selected ? 4 : 2));
		b.AddThemeStyleboxOverride("hover", Box(c.Lightened(0.1f), 10, 0, Colors.White, 3));
		b.AddThemeStyleboxOverride("pressed", Box(c.Darkened(0.1f), 10, 0, Colors.White, 4));
		b.Pressed += onPressed;
		return b;
	}

	/// <summary>Ancora o controle num ponto da tela e posiciona por deslocamento a partir dele.</summary>
	public static T Anchor<T>(T c, Control.LayoutPreset preset, Vector2 offset, Vector2 size) where T : Control
	{
		c.SetAnchorsPreset(preset);
		c.OffsetLeft = offset.X;
		c.OffsetTop = offset.Y;
		c.OffsetRight = offset.X + size.X;
		c.OffsetBottom = offset.Y + size.Y;
		return c;
	}

	public static string Stars(float rating)
	{
		int full = Mathf.Clamp(Mathf.RoundToInt(rating), 0, 5);
		return new string('*', full) + new string('-', 5 - full);
	}
}
