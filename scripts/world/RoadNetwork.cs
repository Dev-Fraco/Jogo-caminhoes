using Godot;
using System.Collections.Generic;

namespace EntregadorBR;

/// <summary>
/// Malha viária em grade. Cruzamentos em (i·P, 0, j·P) com i, j de 0 a N.
/// Direções: 0 = +X (leste), 1 = +Z (sul), 2 = -X (oeste), 3 = -Z (norte).
/// Mão de direção brasileira: faixa à direita do sentido de circulação.
/// </summary>
public static class RoadNetwork
{
	public static int N => GameData.CityBlocks;
	public static float P => GameData.BlockPitch;

	public static readonly Vector3[] DirVecs = { Vector3.Right, Vector3.Back, Vector3.Left, Vector3.Forward };

	public static Vector3 Dir(int d) => DirVecs[d & 3];
	public static int Axis(int d) => d & 1;               // 0 = anda em X, 1 = anda em Z
	public static int Opposite(int d) => (d + 2) & 3;
	public static Vector3 RightOf(Vector3 f) => f.Cross(Vector3.Up);

	public static Vector3 NodePos(int i, int j) => new(i * P, 0, j * P);
	public static bool InGrid(int i, int j) => i >= 0 && j >= 0 && i <= N && j <= N;

	public static Vector2I Step(Vector2I n, int d) => d switch
	{
		0 => new Vector2I(n.X + 1, n.Y),
		1 => new Vector2I(n.X, n.Y + 1),
		2 => new Vector2I(n.X - 1, n.Y),
		_ => new Vector2I(n.X, n.Y - 1),
	};

	public static bool HasRoad(Vector2I n, int d)
	{
		var m = Step(n, d);
		return InGrid(m.X, m.Y);
	}

	public static int Degree(int i, int j)
	{
		int c = 0;
		for (int d = 0; d < 4; d++) if (HasRoad(new Vector2I(i, j), d)) c++;
		return c;
	}

	/// <summary>Cruzamento mais próximo de uma posição.</summary>
	public static Vector2I NearestNode(Vector3 p) =>
		new(Mathf.Clamp(Mathf.RoundToInt(p.X / P), 0, N), Mathf.Clamp(Mathf.RoundToInt(p.Z / P), 0, N));

	/// <summary>Se a posição está dentro da área de um cruzamento, devolve qual.</summary>
	public static bool InsideIntersection(Vector3 p, out Vector2I node)
	{
		node = NearestNode(p);
		var c = NodePos(node.X, node.Y);
		return Mathf.Abs(p.X - c.X) < GameData.HalfRoad && Mathf.Abs(p.Z - c.Z) < GameData.HalfRoad;
	}

	/// <summary>Ponto mais próximo no eixo de alguma rua, com os dois cruzamentos do trecho.</summary>
	public static Vector3 NearestRoadPoint(Vector3 p, out Vector2I a, out Vector2I b)
	{
		float max = N * P;
		// Rua horizontal (z constante)
		int j = Mathf.Clamp(Mathf.RoundToInt(p.Z / P), 0, N);
		float hx = Mathf.Clamp(p.X, 0, max);
		var hp = new Vector3(hx, 0, j * P);
		// Rua vertical (x constante)
		int i = Mathf.Clamp(Mathf.RoundToInt(p.X / P), 0, N);
		float vz = Mathf.Clamp(p.Z, 0, max);
		var vp = new Vector3(i * P, 0, vz);
		var flat = new Vector3(p.X, 0, p.Z);
		if (flat.DistanceSquaredTo(hp) <= flat.DistanceSquaredTo(vp))
		{
			int i0 = Mathf.Clamp(Mathf.FloorToInt(hx / P), 0, N - 1);
			a = new Vector2I(i0, j); b = new Vector2I(i0 + 1, j);
			return hp;
		}
		int j0 = Mathf.Clamp(Mathf.FloorToInt(vz / P), 0, N - 1);
		a = new Vector2I(i, j0); b = new Vector2I(i, j0 + 1);
		return vp;
	}

	/// <summary>
	/// Rota pelas ruas (eixo das vias) de "from" até "to", usando Dijkstra sobre os cruzamentos.
	/// Devolve a polilinha começando em "from" e terminando em "to".
	/// </summary>
	public static List<Vector3> Route(Vector3 from, Vector3 to)
	{
		var startPt = NearestRoadPoint(from, out var sa, out var sb);
		var endPt = NearestRoadPoint(to, out var ea, out var eb);
		var result = new List<Vector3> { Flat(from), startPt };

		// Mesmo trecho: vai direto.
		if ((sa == ea && sb == eb) || (sa == eb && sb == ea))
		{
			result.Add(endPt);
			result.Add(Flat(to));
			return Simplify(result);
		}

		var dist = new Dictionary<Vector2I, float>();
		var prev = new Dictionary<Vector2I, Vector2I>();
		var open = new PriorityQueue<Vector2I, float>();
		void Seed(Vector2I n)
		{
			float d = startPt.DistanceTo(NodePos(n.X, n.Y));
			if (!dist.TryGetValue(n, out var old) || d < old)
			{
				dist[n] = d;
				open.Enqueue(n, d);
			}
		}
		Seed(sa); Seed(sb);
		while (open.TryDequeue(out var cur, out var cd))
		{
			if (cd > dist[cur] + 0.001f) continue;
			for (int d = 0; d < 4; d++)
			{
				if (!HasRoad(cur, d)) continue;
				var nx = Step(cur, d);
				float nd = cd + P;
				if (!dist.TryGetValue(nx, out var od) || nd < od)
				{
					dist[nx] = nd;
					prev[nx] = cur;
					open.Enqueue(nx, nd);
				}
			}
		}
		// Escolhe a ponta do trecho final que dá o menor total.
		float ta = dist.GetValueOrDefault(ea, float.MaxValue) + NodePos(ea.X, ea.Y).DistanceTo(endPt);
		float tb = dist.GetValueOrDefault(eb, float.MaxValue) + NodePos(eb.X, eb.Y).DistanceTo(endPt);
		var last = ta <= tb ? ea : eb;
		var chain = new List<Vector3>();
		var walk = last;
		chain.Add(NodePos(walk.X, walk.Y));
		while (prev.TryGetValue(walk, out var p))
		{
			walk = p;
			chain.Add(NodePos(walk.X, walk.Y));
		}
		chain.Reverse();
		result.AddRange(chain);
		result.Add(endPt);
		result.Add(Flat(to));
		return Simplify(result);
	}

	public static float Length(List<Vector3> pts)
	{
		float l = 0;
		for (int k = 1; k < pts.Count; k++) l += pts[k - 1].DistanceTo(pts[k]);
		return l;
	}

	private static Vector3 Flat(Vector3 v) => new(v.X, 0, v.Z);

	private static List<Vector3> Simplify(List<Vector3> pts)
	{
		var outPts = new List<Vector3>();
		foreach (var p in pts)
			if (outPts.Count == 0 || outPts[^1].DistanceSquaredTo(p) > 0.25f) outPts.Add(p);
		// Remove pontos colineares.
		for (int k = outPts.Count - 2; k >= 1; k--)
		{
			var a = (outPts[k] - outPts[k - 1]).Normalized();
			var b = (outPts[k + 1] - outPts[k]).Normalized();
			if (a.Dot(b) > 0.999f) outPts.RemoveAt(k);
		}
		return outPts;
	}

	/// <summary>Nome da rua mais próxima (para mostrar endereços).</summary>
	public static string StreetName(Vector3 p)
	{
		NearestRoadPoint(p, out var a, out var b);
		if (a.Y == b.Y) return GameData.StreetsX[a.Y % GameData.StreetsX.Length];
		return GameData.StreetsZ[a.X % GameData.StreetsZ.Length];
	}
}
