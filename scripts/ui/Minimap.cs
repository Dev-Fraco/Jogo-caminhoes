using Godot;

namespace EntregadorBR;

/// <summary>Minimapa centrado no jogador (norte para cima) com ruas, rota e destinos.</summary>
public partial class Minimap : Control
{
	public float RangeMeters = 130f;

	public override void _Ready()
	{
		MouseFilter = MouseFilterEnum.Ignore;
		ClipContents = true;
	}

	public override void _Process(double delta) => QueueRedraw();

	public override void _Draw()
	{
		var player = Player.Instance;
		if (player == null) return;
		var center = Size * 0.5f;
		float scale = Size.X * 0.5f / RangeMeters;
		var me = player.CurrentVehicle != null ? player.CurrentVehicle.GlobalPosition : player.GlobalPosition;
		Vector2 ToMap(Vector3 w) => center + new Vector2(w.X - me.X, w.Z - me.Z) * scale;

		DrawRect(new Rect2(Vector2.Zero, Size), new Color(0.32f, 0.45f, 0.28f));
		float P = GameData.BlockPitch;
		int N = GameData.CityBlocks;
		float roadPx = GameData.RoadWidth * scale;
		// Ruas
		var roadColor = new Color(0.2f, 0.2f, 0.23f);
		for (int i = 0; i <= N; i++)
		{
			DrawLine(ToMap(new Vector3(i * P, 0, 0)), ToMap(new Vector3(i * P, 0, N * P)), roadColor, roadPx);
			DrawLine(ToMap(new Vector3(0, 0, i * P)), ToMap(new Vector3(N * P, 0, i * P)), roadColor, roadPx);
		}
		// Quarteirões
		float h = GameData.HalfRoad;
		for (int bx = 0; bx < N; bx++)
			for (int by = 0; by < N; by++)
			{
				var a = ToMap(new Vector3(bx * P + h, 0, by * P + h));
				var b = ToMap(new Vector3((bx + 1) * P - h, 0, (by + 1) * P - h));
				DrawRect(new Rect2(a, b - a), new Color(0.72f, 0.7f, 0.66f));
				var a2 = ToMap(new Vector3(bx * P + h + 3.5f, 0, by * P + h + 3.5f));
				var b2 = ToMap(new Vector3((bx + 1) * P - h - 3.5f, 0, (by + 1) * P - h - 3.5f));
				DrawRect(new Rect2(a2, b2 - a2), new Color(0.55f, 0.52f, 0.5f));
			}

		// Lojas e restaurantes
		var city = City.Instance;
		if (city != null)
		{
			foreach (var poi in city.Pois)
			{
				if (poi.Kind == PoiKind.Customer) continue;
				var p = ToMap(poi.Door);
				if (poi.Kind == PoiKind.Restaurant) DrawCircle(p, 4.5f, new Color(1f, 0.55f, 0.1f));
				else DrawRect(new Rect2(p - new Vector2(6, 6), new Vector2(12, 12)), poi.Color);
			}
		}

		// Rota
		var dm = DeliveryManager.Instance;
		if (dm != null && dm.Route.Count > 1)
		{
			var pts = new Vector2[dm.Route.Count];
			for (int k = 0; k < pts.Length; k++) pts[k] = ToMap(dm.Route[k]);
			DrawPolyline(pts, new Color(0.1f, 0.85f, 1f), 5f, true);
		}
		if (dm?.Target != null)
		{
			var t = ToMap(dm.Target.Value);
			t = t.Clamp(new Vector2(10, 10), Size - new Vector2(10, 10));
			bool pickup = dm.Stage is DeliveryStage.ToRestaurant or DeliveryStage.PickingUp;
			DrawCircle(t, 10, Colors.Black);
			DrawCircle(t, 8, pickup ? new Color(1f, 0.75f, 0.1f) : new Color(0.2f, 1f, 0.45f));
		}

		// Viaturas (o jogador "sabe" onde estão: ajuda a evitar multas)
		foreach (var car in TrafficCar.All)
			if (car.IsPolice)
			{
				var p = ToMap(car.GlobalPosition);
				DrawRect(new Rect2(p - new Vector2(4, 4), new Vector2(8, 8)), new Color(0.2f, 0.4f, 1f));
			}

		// Jogador (seta)
		float yaw = player.CurrentVehicle != null ? player.CurrentVehicle.Rotation.Y : player.Yaw;
		var fwd = new Vector2(-Mathf.Sin(yaw), -Mathf.Cos(yaw));
		var right = new Vector2(-fwd.Y, fwd.X);
		var tri = new[] { center + fwd * 12, center - fwd * 8 + right * 8, center - fwd * 4, center - fwd * 8 - right * 8 };
		DrawColoredPolygon(tri, Colors.White);
		DrawPolyline(new[] { tri[0], tri[1], tri[2], tri[3], tri[0] }, Colors.Black, 2f, true);

		DrawRect(new Rect2(Vector2.Zero, Size), new Color(1, 1, 1, 0.6f), false, 3f);
		var font = ThemeDB.FallbackFont;
		DrawString(font, new Vector2(Size.X * 0.5f - 5, 18), "N", HorizontalAlignment.Left, -1, 18, Colors.White);
	}
}
