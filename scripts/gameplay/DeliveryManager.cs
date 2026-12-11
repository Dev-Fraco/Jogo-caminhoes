using Godot;
using System;
using System.Collections.Generic;

namespace EntregadorBR;

public enum DeliveryStage { Offline, Searching, Offer, ToRestaurant, PickingUp, ToCustomer, DroppingOff }

public sealed class Order
{
	public int Id;
	public Poi Restaurant;
	public Poi Customer;
	public string Food;
	public float Pay;
	public float DistToRestaurant;
	public float DistDelivery;
	public float ExpectedTime;    // segundos (do aceite até a entrega)
	public float AcceptedAt;
	public bool Damaged;
}

/// <summary>
/// Fluxo do app de entregas: ficar online → receber oferta → aceitar/recusar →
/// ir ao restaurante → retirar → levar ao cliente → entregar e receber (com gorjeta).
/// </summary>
public partial class DeliveryManager : Node
{
	public static DeliveryManager Instance { get; private set; }

	public const float OfferTimeout = 20f;
	public const float PickupTime = 3f;
	public const float DropTime = 2.5f;
	public const float ArriveRadius = 4.5f;

	public DeliveryStage Stage { get; private set; } = DeliveryStage.Offline;
	public Order Current { get; private set; }
	public float Timer { get; private set; }
	public float Progress { get; private set; }
	public List<Vector3> Route { get; private set; } = new();
	public float RouteLength { get; private set; }
	public int RouteVersion { get; private set; }
	public Vector3? Target { get; private set; }
	public string LastResult { get; private set; } = "";
	public float Elapsed => Current == null ? 0 : GameTime - Current.AcceptedAt;

	public event Action Changed;

	private readonly RandomNumberGenerator _rng = new();
	private float _routeTimer;
	private int _nextId = 1;
	private float GameTime => Time.GetTicksMsec() / 1000f;

	public override void _EnterTree() => Instance = this;

	public override void _ExitTree()
	{
		if (Instance == this) Instance = null;
	}

	public override void _Ready() => _rng.Randomize();

	private void SetStage(DeliveryStage s)
	{
		Stage = s;
		Changed?.Invoke();
	}

	public void GoOnline()
	{
		if (Stage != DeliveryStage.Offline) return;
		StartSearching();
	}

	public void GoOffline()
	{
		if (Stage is DeliveryStage.Searching or DeliveryStage.Offer)
		{
			Current = null;
			SetStage(DeliveryStage.Offline);
		}
	}

	private void StartSearching()
	{
		Current = null;
		Timer = _rng.RandfRange(4f, 10f);
		ClearRoute();
		SetStage(DeliveryStage.Searching);
	}

	public void Accept()
	{
		if (Stage != DeliveryStage.Offer || Current == null) return;
		Current.AcceptedAt = GameTime;
		SetStage(DeliveryStage.ToRestaurant);
		RefreshRoute();
		GameState.I.Notify($"Pedido aceito! Vá até {Current.Restaurant.Name}.");
	}

	public void Decline()
	{
		if (Stage != DeliveryStage.Offer) return;
		GameState.I.Notify("Pedido recusado. Procurando outro...");
		StartSearching();
	}

	/// <summary>Cancela uma entrega em andamento (afeta a avaliação).</summary>
	public void CancelCurrent()
	{
		if (Current == null || Stage is DeliveryStage.Offline or DeliveryStage.Searching or DeliveryStage.Offer) return;
		var gs = GameState.I;
		gs.RatingSum += 1;
		gs.RatingCount += 1;
		gs.Notify("Entrega cancelada. Sua avaliação caiu.");
		StartSearching();
		gs.Save();
	}

	public void OnCrash()
	{
		if (Current != null && Stage is DeliveryStage.ToCustomer or DeliveryStage.DroppingOff && !Current.Damaged)
		{
			Current.Damaged = true;
			GameState.I.Notify("Ih! O pedido pode ter sido danificado na queda.");
		}
	}

	public void OnRunOver() { }

	private Vector3 PlayerPos()
	{
		var p = Player.Instance;
		if (p == null) return Vector3.Zero;
		return p.CurrentVehicle != null ? p.CurrentVehicle.GlobalPosition : p.GlobalPosition;
	}

	private float PlayerSpeed()
	{
		var p = Player.Instance;
		if (p == null) return 0;
		if (p.CurrentVehicle != null) return Mathf.Abs(p.CurrentVehicle.Speed);
		return new Vector3(p.Velocity.X, 0, p.Velocity.Z).Length();
	}

	private static float AverageSpeed()
	{
		var def = GameData.GetVehicle(GameState.I.CurrentVehicle);
		if (def == null) return 3.5f;
		return def.Kind switch
		{
			VehicleKind.Bicycle => 4.6f,
			VehicleKind.EBike => 6.0f,
			VehicleKind.Moto125 => 8.0f,
			_ => 8.8f,
		};
	}

	private Order GenerateOffer()
	{
		var city = City.Instance;
		if (city == null || city.Restaurants.Count == 0 || city.Customers.Count == 0) return null;
		var from = PlayerPos();
		// Restaurante: sorteia alguns e prefere os mais próximos.
		Poi rest = null;
		float restDist = float.MaxValue;
		for (int k = 0; k < 3; k++)
		{
			var r = city.Restaurants[_rng.RandiRange(0, city.Restaurants.Count - 1)];
			float d = RoadNetwork.Length(RoadNetwork.Route(from, r.Door));
			if (d < restDist) { restDist = d; rest = r; }
		}
		// Cliente a uma distância razoável do restaurante.
		Poi cust = null;
		float custDist = 0;
		for (int k = 0; k < 12; k++)
		{
			var c = city.Customers[_rng.RandiRange(0, city.Customers.Count - 1)];
			float d = RoadNetwork.Length(RoadNetwork.Route(rest.Door, c.Door));
			cust = c; custDist = d;
			if (d > 120f && d < 650f) break;
		}
		float pay = 5.5f + custDist * 0.017f + restDist * 0.006f;
		pay = Mathf.Round(pay * 2f) / 2f;
		return new Order
		{
			Id = _nextId++,
			Restaurant = rest,
			Customer = cust,
			Food = GameData.Foods[_rng.RandiRange(0, GameData.Foods.Length - 1)],
			Pay = pay,
			DistToRestaurant = restDist,
			DistDelivery = custDist,
			ExpectedTime = (restDist + custDist) / AverageSpeed() + PickupTime + DropTime + 30f,
		};
	}

	public override void _Process(double delta)
	{
		float dt = (float)delta;
		switch (Stage)
		{
			case DeliveryStage.Searching:
				Timer -= dt;
				if (Timer <= 0)
				{
					Current = GenerateOffer();
					if (Current == null) { Timer = 5; break; }
					Timer = OfferTimeout;
					SetStage(DeliveryStage.Offer);
					GameState.I.Notify($"Novo pedido! {Current.Restaurant.Name} - {GameData.Money(Current.Pay)}");
				}
				break;
			case DeliveryStage.Offer:
				Timer -= dt;
				if (Timer <= 0)
				{
					GameState.I.Notify("O pedido expirou. Procurando outro...");
					StartSearching();
				}
				break;
			case DeliveryStage.ToRestaurant:
			case DeliveryStage.PickingUp:
				UpdateTravel(dt, Current.Restaurant, DeliveryStage.ToRestaurant, DeliveryStage.PickingUp, PickupTime, OnPickedUp);
				break;
			case DeliveryStage.ToCustomer:
			case DeliveryStage.DroppingOff:
				UpdateTravel(dt, Current.Customer, DeliveryStage.ToCustomer, DeliveryStage.DroppingOff, DropTime, OnDelivered);
				break;
		}
	}

	private void UpdateTravel(float dt, Poi goal, DeliveryStage travel, DeliveryStage action, float actionTime, Action done)
	{
		var pos = PlayerPos();
		float dist = new Vector3(pos.X - goal.Door.X, 0, pos.Z - goal.Door.Z).Length();
		bool there = dist < ArriveRadius && PlayerSpeed() < 1.6f && !(Player.Instance?.IsDown ?? true);
		if (Stage == travel)
		{
			_routeTimer -= dt;
			if (_routeTimer <= 0) RefreshRoute();
			if (there)
			{
				Progress = 0;
				SetStage(action);
			}
		}
		else
		{
			if (!there)
			{
				Progress = 0;
				SetStage(travel);
				return;
			}
			Progress += dt / actionTime;
			if (Progress >= 1f)
			{
				Progress = 0;
				done();
			}
		}
	}

	private void OnPickedUp()
	{
		GameState.I.Notify($"Pedido retirado: {Current.Food}. Leve até {Current.Customer.Name}.");
		SetStage(DeliveryStage.ToCustomer);
		RefreshRoute();
	}

	private void OnDelivered()
	{
		var gs = GameState.I;
		var o = Current;
		float ratio = Elapsed / Mathf.Max(o.ExpectedTime, 1f);
		float tipChance = ratio < 0.7f ? 0.85f : ratio < 1f ? 0.6f : ratio < 1.3f ? 0.25f : 0.05f;
		if (o.Damaged) tipChance *= 0.25f;
		float tip = 0;
		if (_rng.Randf() < tipChance)
		{
			tip = ratio < 0.7f ? _rng.RandiRange(4, 10) : _rng.RandiRange(2, 6);
		}
		int stars = ratio < 1f ? 5 : ratio < 1.3f ? 4 : ratio < 1.7f ? 3 : 2;
		if (o.Damaged) stars = Mathf.Max(1, stars - 2);

		gs.AddMoney(o.Pay + tip);
		gs.Deliveries++;
		gs.TotalEarned += o.Pay + tip;
		gs.TotalTips += tip;
		gs.RatingSum += stars;
		gs.RatingCount++;
		string time = FormatTime(Elapsed);
		LastResult = $"Entrega #{o.Id} concluída em {time}\n"
			+ $"Valor: {GameData.Money(o.Pay)}\n"
			+ (tip > 0 ? $"Gorjeta: {GameData.Money(tip)}\n" : "Sem gorjeta desta vez.\n")
			+ $"Avaliação: {new string('*', stars)}{new string('-', 5 - stars)} ({stars}/5)"
			+ (o.Damaged ? "\nO cliente reclamou do pedido amassado." : "");
		gs.Notify(tip > 0
			? $"Entregue! +{GameData.Money(o.Pay)} e gorjeta de {GameData.Money(tip)}"
			: $"Entregue! +{GameData.Money(o.Pay)}");
		gs.Save();
		StartSearching();
	}

	public static string FormatTime(float s)
	{
		int t = Mathf.Max(0, Mathf.RoundToInt(s));
		return $"{t / 60}:{t % 60:00}";
	}

	private void ClearRoute()
	{
		Route = new List<Vector3>();
		RouteLength = 0;
		Target = null;
		RouteVersion++;
	}

	public void RefreshRoute()
	{
		_routeTimer = 1.2f;
		if (Current == null) { ClearRoute(); return; }
		var goal = Stage is DeliveryStage.ToRestaurant or DeliveryStage.PickingUp ? Current.Restaurant : Current.Customer;
		Route = RoadNetwork.Route(PlayerPos(), goal.Door);
		RouteLength = RoadNetwork.Length(Route);
		Target = goal.Door;
		RouteVersion++;
	}

	public Poi CurrentGoal => Current == null ? null
		: Stage is DeliveryStage.ToRestaurant or DeliveryStage.PickingUp ? Current.Restaurant
		: Stage is DeliveryStage.ToCustomer or DeliveryStage.DroppingOff ? Current.Customer : null;
}
