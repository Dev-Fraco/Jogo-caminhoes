using Godot;

namespace EntregadorBR;

public enum Infraction { RedLight, RunOver }

/// <summary>
/// Infrações só geram multa se uma viatura estiver perto e com visão livre do local.
/// </summary>
public static class PoliceSystem
{
	public const float WitnessRange = 55f;
	private static ulong _lastFineMs;

	public static void Report(Vector3 pos, Infraction infraction, bool motorized)
	{
		ulong now = Time.GetTicksMsec();
		if (now - _lastFineMs < 4000) return; // evita multa duplicada pelo mesmo evento
		var witness = FindWitness(pos);
		if (witness == null) return;
		_lastFineMs = now;
		witness.Alert(10f);
		if (infraction == Infraction.RedLight)
			GameState.I.Fine(motorized ? GameData.FineRedLight : GameData.FineRedLightBike, "avançou o sinal vermelho");
		else
			GameState.I.Fine(GameData.FineRunOver, "atropelamento de pedestre");
	}

	public static TrafficCar FindWitness(Vector3 pos)
	{
		foreach (var car in TrafficCar.All)
		{
			if (!car.IsPolice) continue;
			var from = car.GlobalPosition + Vector3.Up * 1.6f;
			var to = pos + Vector3.Up * 1.0f;
			if (from.DistanceTo(to) > WitnessRange) continue;
			var space = car.GetWorld3D().DirectSpaceState;
			var q = PhysicsRayQueryParameters3D.Create(from, to, 1u);
			var hit = space.IntersectRay(q);
			if (hit.Count == 0) return car;
		}
		return null;
	}
}
