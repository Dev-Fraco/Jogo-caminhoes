using Godot;
using Godot.Collections;

namespace EntregadorBR;

/// <summary>Aparência do personagem (salva junto com o jogo).</summary>
public sealed class Appearance
{
	public Color Skin = GameData.SkinTones[2];
	public Color Top = GameData.ClothColors[2];
	public Color Bottom = GameData.ClothColors[8];
	public Color Shoes = GameData.ClothColors[1];
	public Color HatColor = GameData.ClothColors[2];
	public Color BagColor = new(0.85f, 0.1f, 0.1f);
	public int Hat = 1;           // 0 nenhum, 1 boné, 2 chapéu
	public bool Beard = true;
	public float Height = 1.0f;   // escala 0.92..1.08

	public Appearance Clone() => (Appearance)MemberwiseClone();

	public static Appearance Random(RandomNumberGenerator rng)
	{
		var c = GameData.ClothColors;
		return new Appearance
		{
			Skin = GameData.SkinTones[rng.RandiRange(0, GameData.SkinTones.Length - 1)],
			Top = c[rng.RandiRange(0, c.Length - 1)],
			Bottom = c[rng.RandiRange(0, c.Length - 1)],
			Shoes = c[rng.RandiRange(0, c.Length - 1)],
			HatColor = c[rng.RandiRange(0, c.Length - 1)],
			Hat = rng.RandiRange(0, 2),
			Beard = rng.Randf() < 0.5f,
			Height = rng.RandfRange(0.93f, 1.06f),
		};
	}

	public Dictionary ToDict() => new()
	{
		["skin"] = Skin.ToHtml(), ["top"] = Top.ToHtml(), ["bottom"] = Bottom.ToHtml(), ["shoes"] = Shoes.ToHtml(),
		["hat_color"] = HatColor.ToHtml(), ["bag"] = BagColor.ToHtml(), ["hat"] = Hat, ["beard"] = Beard,
		["height"] = Height,
	};

	public static Appearance FromDict(Dictionary d)
	{
		var a = new Appearance();
		if (d == null) return a;
		Color C(string k, Color def) => d.ContainsKey(k) ? Color.FromHtml((string)d[k]) : def;
		a.Skin = C("skin", a.Skin); a.Top = C("top", a.Top); a.Bottom = C("bottom", a.Bottom);
		a.Shoes = C("shoes", a.Shoes); a.HatColor = C("hat_color", a.HatColor); a.BagColor = C("bag", a.BagColor);
		if (d.ContainsKey("hat")) a.Hat = (int)d["hat"];
		if (d.ContainsKey("beard")) a.Beard = (bool)d["beard"];
		if (d.ContainsKey("height")) a.Height = (float)d["height"];
		return a;
	}
}
