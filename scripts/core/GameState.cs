using Godot;
using Godot.Collections;
using System;
using GArray = Godot.Collections.Array;

namespace EntregadorBR;

/// <summary>
/// Estado global do jogador (autoload). Guarda perfil, dinheiro, veículos e estatísticas,
/// e faz o salvamento automático em user://save.json.
/// </summary>
public partial class GameState : Node
{
	public static GameState I { get; private set; }

	public const string SavePath = "user://save.json";
	public const float AutoSaveInterval = 30f;

	// Perfil
	public string PlayerName = "Entregador";
	public Appearance Look = new();

	// Progresso
	public float Money = GameData.StartMoney;
	public bool HasCnh;
	public Array<string> OwnedVehicles = new() { "bike" };
	public string CurrentVehicle = "bike";
	public Dictionary VehicleHealth = new();   // id -> 0..100
	public float EBikeBattery = 100f;

	// Estatísticas
	public int Deliveries;
	public float TotalEarned;
	public float TotalTips;
	public float RatingSum;
	public int RatingCount;
	public int Fines;
	public float FinesPaid;

	// Mundo
	public Vector3 PlayerPosition = Vector3.Zero;
	public float PlayerYaw;
	public bool HasPosition;
	public bool FirstPerson;

	public bool HasSave => FileAccess.FileExists(SavePath);
	public float Rating => RatingCount == 0 ? 5f : RatingSum / RatingCount;

	public event Action MoneyChanged;
	public event Action<string> Notified;

	private float _saveTimer;
	public bool AutoSaveEnabled;

	public override void _EnterTree() => I = this;

	public override void _Process(double delta)
	{
		if (!AutoSaveEnabled) return;
		_saveTimer += (float)delta;
		if (_saveTimer >= AutoSaveInterval)
		{
			_saveTimer = 0;
			Save();
		}
	}

	public override void _Notification(int what)
	{
		// No Android o app pode ser fechado a qualquer momento: salva ao ir para segundo plano.
		if (AutoSaveEnabled && (what == NotificationApplicationPaused || what == NotificationWMCloseRequest
			|| what == NotificationApplicationFocusOut))
			Save();
	}

	public void Notify(string text) => Notified?.Invoke(text);

	public void AddMoney(float amount)
	{
		Money += amount;
		MoneyChanged?.Invoke();
	}

	public bool Spend(float amount)
	{
		if (Money < amount) return false;
		Money -= amount;
		MoneyChanged?.Invoke();
		Save();
		return true;
	}

	/// <summary>Multa: pode deixar o saldo negativo (vira dívida).</summary>
	public void Fine(float amount, string reason)
	{
		Money -= amount;
		Fines++;
		FinesPaid += amount;
		MoneyChanged?.Invoke();
		Notify($"MULTA: {reason} (-{GameData.Money(amount)})");
		Save();
	}

	public float GetHealth(string vehicleId) =>
		VehicleHealth.ContainsKey(vehicleId) ? (float)VehicleHealth[vehicleId] : 100f;

	public void SetHealth(string vehicleId, float value) => VehicleHealth[vehicleId] = Mathf.Clamp(value, 0f, 100f);

	public void NewGame(string name, Appearance look)
	{
		PlayerName = string.IsNullOrWhiteSpace(name) ? "Entregador" : name.Trim();
		Look = look.Clone();
		Money = GameData.StartMoney;
		HasCnh = false;
		OwnedVehicles = new Array<string> { "bike" };
		CurrentVehicle = "bike";
		VehicleHealth = new Dictionary();
		EBikeBattery = 100f;
		Deliveries = 0; TotalEarned = 0; TotalTips = 0; RatingSum = 0; RatingCount = 0; Fines = 0; FinesPaid = 0;
		HasPosition = false;
		FirstPerson = false;
		Save();
	}

	public void Save()
	{
		var d = new Dictionary
		{
			["version"] = 1,
			["name"] = PlayerName,
			["look"] = Look.ToDict(),
			["money"] = Money,
			["cnh"] = HasCnh,
			["owned"] = OwnedVehicles,
			["current"] = CurrentVehicle,
			["health"] = VehicleHealth,
			["battery"] = EBikeBattery,
			["deliveries"] = Deliveries,
			["earned"] = TotalEarned,
			["tips"] = TotalTips,
			["rating_sum"] = RatingSum,
			["rating_count"] = RatingCount,
			["fines"] = Fines,
			["fines_paid"] = FinesPaid,
			["pos"] = new GArray { PlayerPosition.X, PlayerPosition.Y, PlayerPosition.Z },
			["yaw"] = PlayerYaw,
			["has_pos"] = HasPosition,
			["first_person"] = FirstPerson,
		};
		using var f = FileAccess.Open(SavePath, FileAccess.ModeFlags.Write);
		if (f == null)
		{
			GD.PushWarning("Não foi possível salvar: " + FileAccess.GetOpenError());
			return;
		}
		f.StoreString(Json.Stringify(d, "\t"));
	}

	public bool Load()
	{
		if (!HasSave) return false;
		using var f = FileAccess.Open(SavePath, FileAccess.ModeFlags.Read);
		if (f == null) return false;
		var parsed = Json.ParseString(f.GetAsText());
		if (parsed.VariantType != Variant.Type.Dictionary) return false;
		var d = parsed.AsGodotDictionary();

		T Get<[MustBeVariant] T>(string key, T def) => d.ContainsKey(key) ? d[key].As<T>() : def;

		PlayerName = Get("name", "Entregador");
		Look = Appearance.FromDict(Get<Dictionary>("look", null));
		Money = Get("money", (float)GameData.StartMoney);
		HasCnh = Get("cnh", false);
		OwnedVehicles = new Array<string>(Get("owned", new GArray { "bike" }));
		if (OwnedVehicles.Count == 0) OwnedVehicles.Add("bike");
		CurrentVehicle = Get("current", "bike");
		VehicleHealth = Get("health", new Dictionary());
		EBikeBattery = Get("battery", 100f);
		Deliveries = Get("deliveries", 0);
		TotalEarned = Get("earned", 0f);
		TotalTips = Get("tips", 0f);
		RatingSum = Get("rating_sum", 0f);
		RatingCount = Get("rating_count", 0);
		Fines = Get("fines", 0);
		FinesPaid = Get("fines_paid", 0f);
		var p = Get("pos", new GArray { 0, 0, 0 });
		PlayerPosition = new Vector3((float)p[0], (float)p[1], (float)p[2]);
		PlayerYaw = Get("yaw", 0f);
		HasPosition = Get("has_pos", false);
		FirstPerson = Get("first_person", false);
		return true;
	}
}
