using Godot;
using System.Collections.Generic;

namespace EntregadorBR;

public enum PoiKind { Restaurant, Customer, BikeShop, MotoShop, DrivingSchool, Workshop, Home }

/// <summary>Ponto de interesse: porta de um restaurante, casa de cliente ou loja.</summary>
public sealed class Poi
{
	public PoiKind Kind;
	public string Name;
	public Vector3 Door;        // ponto na calçada em frente à porta
	public Vector3 Facing;      // direção para a rua
	public string Address;
	public Color Color = Colors.White;
	public Vector2I Block;
}

/// <summary>
/// Gera a cidade fictícia em grade: asfalto, calçadas com meio-fio, faixas, prédios,
/// pontos de interesse, mobiliário urbano e semáforos. O layout usa semente fixa,
/// então a cidade é sempre a mesma (as lojas não mudam de lugar entre partidas).
/// </summary>
public partial class City : Node3D
{
	public static City Instance { get; private set; }

	public const int LayoutSeed = 2026;
	public const float BuildingScale = 10f;
	/// <summary>Os prédios do KayKit têm a fachada voltada para +Z.</summary>
	public const float BuildingFrontYaw = 0f;

	public readonly List<Poi> Pois = new();
	public readonly List<Poi> Restaurants = new();
	public readonly List<Poi> Customers = new();
	public readonly List<Poi> Shops = new();
	public Poi Home;

	private RandomNumberGenerator _rng;
	private StandardMaterial3D _asphalt, _sidewalk, _grass, _lot, _white, _yellow, _poleMat, _trunkMat, _leafMat;
	private readonly List<Transform3D> _dashes = new(), _zebra = new(), _stopLines = new(), _trees = new();
	private StaticBody3D _static;

	private static readonly string[] BuildingModels =
	{
		"res://assets/city/building_A_withoutBase.gltf", "res://assets/city/building_B_withoutBase.gltf",
		"res://assets/city/building_C_withoutBase.gltf", "res://assets/city/building_D_withoutBase.gltf",
		"res://assets/city/building_E_withoutBase.gltf", "res://assets/city/building_F_withoutBase.gltf",
		"res://assets/city/building_G_withoutBase.gltf", "res://assets/city/building_H_withoutBase.gltf",
	};

	public override void _EnterTree() => Instance = this;

	public void Build()
	{
		_rng = new RandomNumberGenerator { Seed = LayoutSeed };
		TrafficLight.ClearRegistry();
		MakeMaterials();
		_static = new StaticBody3D { Name = "Static", CollisionLayer = 1, CollisionMask = 0 };
		AddChild(_static);

		BuildGround();
		for (int bx = 0; bx < GameData.CityBlocks; bx++)
			for (int by = 0; by < GameData.CityBlocks; by++)
				BuildBlock(new Vector2I(bx, by));
		BuildBorder();
		BuildMarkings();
		BuildTrafficLights();
		BuildStreetFurniture();
		AssignPois();
		FlushMultiMeshes();
	}

	// ------------------------------------------------------------------ Materiais

	private static NoiseTexture2D Noise(float freq, int seed, float low = 0.72f)
	{
		var ramp = new Gradient();
		ramp.SetColor(0, new Color(low, low, low));
		ramp.SetColor(1, Colors.White);
		return new NoiseTexture2D
		{
			Width = 256, Height = 256, Seamless = true, GenerateMipmaps = true,
			ColorRamp = ramp,
			Noise = new FastNoiseLite { Frequency = freq, Seed = seed, FractalOctaves = 4 },
		};
	}

	private void MakeMaterials()
	{
		var asphaltNoise = Noise(0.08f, 1);
		_asphalt = new StandardMaterial3D
		{
			AlbedoColor = new Color(0.3f, 0.29f, 0.28f),
			AlbedoTexture = asphaltNoise,
			Roughness = 0.92f,
			Uv1Triplanar = true,
			Uv1Scale = new Vector3(0.12f, 0.12f, 0.12f),
		};
		_sidewalk = new StandardMaterial3D
		{
			AlbedoColor = new Color(0.86f, 0.83f, 0.77f),
			AlbedoTexture = Noise(0.15f, 2),
			Roughness = 0.85f,
			Uv1Triplanar = true,
			Uv1Scale = new Vector3(0.35f, 0.35f, 0.35f),
		};
		_grass = new StandardMaterial3D
		{
			AlbedoColor = new Color(0.36f, 0.55f, 0.25f),
			AlbedoTexture = Noise(0.1f, 3),
			Roughness = 0.95f,
			Uv1Triplanar = true,
			Uv1Scale = new Vector3(0.08f, 0.08f, 0.08f),
		};
		_lot = new StandardMaterial3D
		{
			AlbedoColor = new Color(0.62f, 0.58f, 0.52f),
			AlbedoTexture = Noise(0.2f, 4),
			Roughness = 0.9f,
			Uv1Triplanar = true,
			Uv1Scale = new Vector3(0.25f, 0.25f, 0.25f),
		};
		_white = new StandardMaterial3D { AlbedoColor = new Color(0.93f, 0.93f, 0.9f), Roughness = 0.7f };
		_yellow = new StandardMaterial3D { AlbedoColor = new Color(0.95f, 0.75f, 0.1f), Roughness = 0.7f };
		_poleMat = ModelUtil.Mat(new Color(0.25f, 0.26f, 0.28f), 0.5f, 0.6f);
		_trunkMat = ModelUtil.Mat(new Color(0.36f, 0.26f, 0.18f), 0.9f);
		_leafMat = ModelUtil.Mat(new Color(0.2f, 0.45f, 0.18f), 0.9f);
	}

	// ------------------------------------------------------------------ Chão e quarteirões

	private void AddBox(Vector3 center, Vector3 size, Material mat, bool collide = true, bool shadow = false)
	{
		var mi = new MeshInstance3D
		{
			Mesh = new BoxMesh { Size = size },
			MaterialOverride = mat,
			Position = center,
			CastShadow = shadow ? GeometryInstance3D.ShadowCastingSetting.On : GeometryInstance3D.ShadowCastingSetting.Off,
		};
		AddChild(mi);
		if (collide)
			_static.AddChild(new CollisionShape3D { Shape = new BoxShape3D { Size = size }, Position = center });
	}

	private void BuildGround()
	{
		float size = GameData.CitySize;
		float h = GameData.HalfRoad;
		var mid = new Vector3(size * 0.5f, 0, size * 0.5f);
		// Grama ao redor de tudo.
		AddChild(new MeshInstance3D
		{
			Mesh = new PlaneMesh { Size = new Vector2(size + 400, size + 400) },
			MaterialOverride = _grass,
			Position = mid + Vector3.Down * 0.03f,
		});
		_static.AddChild(new CollisionShape3D
		{
			Shape = new BoxShape3D { Size = new Vector3(size + 400, 1, size + 400) },
			Position = mid + Vector3.Down * 0.5f,
		});
		// Asfalto cobrindo toda a malha viária (os quarteirões ficam por cima).
		float asphaltSize = size + GameData.RoadWidth;
		AddChild(new MeshInstance3D
		{
			Mesh = new PlaneMesh { Size = new Vector2(asphaltSize, asphaltSize) },
			MaterialOverride = _asphalt,
			Position = mid + Vector3.Up * 0.002f,
		});
		_ = h;
	}

	/// <summary>Bloco elevado (calçada) com rampa suave no meio-fio para veículos subirem.</summary>
	private void AddRaisedSlab(Vector3 center, Vector2 size, Material mat)
	{
		float c = GameData.CurbHeight;
		AddChild(new MeshInstance3D
		{
			Mesh = new BoxMesh { Size = new Vector3(size.X, c, size.Y) },
			MaterialOverride = mat,
			Position = center + Vector3.Up * (c * 0.5f),
			CastShadow = GeometryInstance3D.ShadowCastingSetting.Off,
		});
		float r = 0.3f; // largura da rampa de colisão
		float hx = size.X * 0.5f, hz = size.Y * 0.5f;
		var pts = new[]
		{
			new Vector3(-hx - r, 0, -hz - r), new Vector3(hx + r, 0, -hz - r), new Vector3(hx + r, 0, hz + r), new Vector3(-hx - r, 0, hz + r),
			new Vector3(-hx, c, -hz), new Vector3(hx, c, -hz), new Vector3(hx, c, hz), new Vector3(-hx, c, hz),
		};
		_static.AddChild(new CollisionShape3D { Shape = new ConvexPolygonShape3D { Points = pts }, Position = center });
	}

	private void BuildBlock(Vector2I b)
	{
		float P = GameData.BlockPitch;
		float h = GameData.HalfRoad;
		float sw = GameData.SidewalkWidth;
		var center = new Vector3((b.X + 0.5f) * P, 0, (b.Y + 0.5f) * P);
		float slab = P - GameData.RoadWidth;
		AddRaisedSlab(center, new Vector2(slab, slab), _sidewalk);
		float inner = slab - 2 * sw;
		AddChild(new MeshInstance3D
		{
			Mesh = new PlaneMesh { Size = new Vector2(inner, inner) },
			MaterialOverride = _lot,
			Position = center + Vector3.Up * (GameData.CurbHeight + 0.01f),
			CastShadow = GeometryInstance3D.ShadowCastingSetting.Off,
		});

		// Prédios nas 4 faces do quarteirão.
		float x0 = b.X * P + h + sw, x1 = (b.X + 1) * P - h - sw;
		float z0 = b.Y * P + h + sw, z1 = (b.Y + 1) * P - h - sw;
		const float depth = 14f;
		// Norte (rua em z0) e sul: largura total. Leste/oeste: entre eles.
		PlaceRow(b, new Vector3(x0, 0, z0), new Vector3(x1, 0, z0), Vector3.Forward, depth);
		PlaceRow(b, new Vector3(x1, 0, z1), new Vector3(x0, 0, z1), Vector3.Back, depth);
		PlaceRow(b, new Vector3(x0, 0, z1 - depth), new Vector3(x0, 0, z0 + depth), Vector3.Left, depth);
		PlaceRow(b, new Vector3(x1, 0, z0 + depth), new Vector3(x1, 0, z1 - depth), Vector3.Right, depth);

		// Árvores no pátio interno.
		var courtyard = new Vector3((x0 + x1) * 0.5f, GameData.CurbHeight, (z0 + z1) * 0.5f);
		for (int k = 0; k < 3; k++)
			AddTree(courtyard + new Vector3(_rng.RandfRange(-8, 8), 0, _rng.RandfRange(-8, 8)), _rng.RandfRange(0.9f, 1.4f));
	}

	private sealed class Slot
	{
		public Vector3 Door, Facing;
		public Vector2I Block;
	}
	private readonly List<Slot> _slots = new();

	/// <summary>Enfileira prédios de "a" até "b" com a fachada virada para "outward".</summary>
	private void PlaceRow(Vector2I block, Vector3 a, Vector3 b, Vector3 outward, float depth)
	{
		float length = a.DistanceTo(b);
		var along = (b - a).Normalized();
		var picks = new List<(string path, float width)>();
		float used = 0;
		int guard = 0;
		while (guard++ < 20)
		{
			string path = BuildingModels[_rng.RandiRange(0, BuildingModels.Length - 1)];
			var bounds = ModelUtil.ModelBounds(path);
			float w = bounds.Size.X * BuildingScale;
			if (used + w > length) break;
			picks.Add((path, w));
			used += w + 0.6f;
		}
		if (picks.Count == 0) return;
		float gap = (length - used) / (picks.Count + 1);
		float cursor = gap;
		foreach (var (path, w) in picks)
		{
			var mid = a + along * (cursor + w * 0.5f);
			cursor += w + 0.6f + gap;
			var pivot = new Node3D { Name = "Predio" };
			AddChild(pivot);
			var bounds = ModelUtil.ModelBounds(path);
			var model = ModelUtil.Scene(path).Instantiate<Node3D>();
			pivot.AddChild(model);
			model.Scale = Vector3.One * BuildingScale;
			float d = bounds.Size.Z * BuildingScale;
			model.Position = new Vector3(-bounds.GetCenter().X * BuildingScale, -bounds.Position.Y * BuildingScale + GameData.CurbHeight, -bounds.GetCenter().Z * BuildingScale);
			// Fachada (+Z do modelo) voltada para a rua.
			pivot.Basis = Basis.LookingAt(-outward, Vector3.Up) * Basis.FromEuler(new Vector3(0, Mathf.DegToRad(BuildingFrontYaw), 0));
			var basePos = mid - outward * (d * 0.5f);
			pivot.Position = basePos;
			var shape = new CollisionShape3D
			{
				Shape = new BoxShape3D { Size = new Vector3(bounds.Size.X * BuildingScale, bounds.Size.Y * BuildingScale, d) },
				Transform = new Transform3D(pivot.Basis, basePos + Vector3.Up * (bounds.Size.Y * BuildingScale * 0.5f + GameData.CurbHeight)),
			};
			_static.AddChild(shape);
			_slots.Add(new Slot { Door = mid + outward * 1.4f + Vector3.Up * GameData.CurbHeight, Facing = outward, Block = block });
		}
	}

	private void BuildBorder()
	{
		float size = GameData.CitySize;
		float h = GameData.HalfRoad;
		const float w = 8f;
		var mid = size * 0.5f;
		float len = size + 2 * h + 2 * w;
		AddRaisedSlab(new Vector3(mid, 0, -h - w * 0.5f), new Vector2(len, w), _sidewalk);
		AddRaisedSlab(new Vector3(mid, 0, size + h + w * 0.5f), new Vector2(len, w), _sidewalk);
		AddRaisedSlab(new Vector3(-h - w * 0.5f, 0, mid), new Vector2(w, size + 2 * h), _sidewalk);
		AddRaisedSlab(new Vector3(size + h + w * 0.5f, 0, mid), new Vector2(w, size + 2 * h), _sidewalk);
		// Muros invisíveis no limite da cidade.
		float e = h + w;
		void Wall(Vector3 c, Vector3 s) => _static.AddChild(new CollisionShape3D { Shape = new BoxShape3D { Size = s }, Position = c });
		Wall(new Vector3(mid, 2, -e - 0.5f), new Vector3(len + 2, 4, 1));
		Wall(new Vector3(mid, 2, size + e + 0.5f), new Vector3(len + 2, 4, 1));
		Wall(new Vector3(-e - 0.5f, 2, mid), new Vector3(1, 4, len + 2));
		Wall(new Vector3(size + e + 0.5f, 2, mid), new Vector3(1, 4, len + 2));
		// Fileira de árvores na borda.
		for (float t = -h; t <= size + h; t += 9f)
		{
			AddTree(new Vector3(t, GameData.CurbHeight, -h - w + 2.5f), _rng.RandfRange(1f, 1.5f));
			AddTree(new Vector3(t, GameData.CurbHeight, size + h + w - 2.5f), _rng.RandfRange(1f, 1.5f));
			AddTree(new Vector3(-h - w + 2.5f, GameData.CurbHeight, t), _rng.RandfRange(1f, 1.5f));
			AddTree(new Vector3(size + h + w - 2.5f, GameData.CurbHeight, t), _rng.RandfRange(1f, 1.5f));
		}
	}

	// ------------------------------------------------------------------ Sinalização horizontal

	private void BuildMarkings()
	{
		int N = GameData.CityBlocks;
		float P = GameData.BlockPitch;
		float h = GameData.HalfRoad;
		const float y = 0.012f;
		for (int i = 0; i <= N; i++)
			for (int j = 0; j <= N; j++)
			{
				var node = new Vector2I(i, j);
				var c = RoadNetwork.NodePos(i, j);
				bool lit = RoadNetwork.Degree(i, j) >= 3;
				for (int d = 0; d < 4; d++)
				{
					if (!RoadNetwork.HasRoad(node, d)) continue;
					var f = RoadNetwork.Dir(d);
					var right = RoadNetwork.RightOf(f);
					// Faixa central amarela tracejada (só nos trechos que saem para +X/+Z, para não duplicar).
					if (d == 0 || d == 1)
					{
						for (float t = GameData.StopLineDist + 1f; t < P - GameData.StopLineDist - 1f; t += 6f)
							_dashes.Add(new Transform3D((Basis.LookingAt(f, Vector3.Up) * Basis.FromScale(new Vector3(0.15f, 0.02f, 3f))), c + f * (t + 1.5f) + Vector3.Up * y));
					}
					if (!lit) continue;
					// Faixa de pedestres (zebra) na boca do cruzamento.
					var zebraCenter = c + f * (h + 1.6f);
					for (float s = -h + 0.6f; s <= h - 0.5f; s += 1.1f)
						_zebra.Add(new Transform3D((Basis.LookingAt(f, Vector3.Up) * Basis.FromScale(new Vector3(0.55f, 0.02f, 3f))), zebraCenter + right * s + Vector3.Up * y));
					// Linha de retenção na faixa de quem CHEGA por esta direção (do lado oposto de f).
					var approach = RoadNetwork.Opposite(d); // carros chegando andam em -f
					var fa = RoadNetwork.Dir(approach);
					var ra = RoadNetwork.RightOf(fa);
					var stopPos = c - fa * (GameData.StopLineDist - 0.3f) + ra * (h * 0.5f);
					_stopLines.Add(new Transform3D((Basis.LookingAt(fa, Vector3.Up) * Basis.FromScale(new Vector3(h - 0.3f, 0.02f, 0.45f))), stopPos + Vector3.Up * y));
				}
			}
	}

	private void FlushMultiMeshes()
	{
		void Emit(List<Transform3D> list, Mesh mesh, Material mat, bool shadow = false)
		{
			if (list.Count == 0) return;
			var mm = new MultiMesh { TransformFormat = MultiMesh.TransformFormatEnum.Transform3D, Mesh = mesh, InstanceCount = list.Count };
			for (int k = 0; k < list.Count; k++) mm.SetInstanceTransform(k, list[k]);
			AddChild(new MultiMeshInstance3D
			{
				Multimesh = mm,
				MaterialOverride = mat,
				CastShadow = shadow ? GeometryInstance3D.ShadowCastingSetting.On : GeometryInstance3D.ShadowCastingSetting.Off,
			});
		}
		var unit = new BoxMesh { Size = Vector3.One };
		Emit(_dashes, unit, _yellow);
		Emit(_zebra, unit, _white);
		Emit(_stopLines, unit, _white);
		// Árvores: tronco + copa.
		var trunks = new List<Transform3D>();
		var crowns = new List<Transform3D>();
		foreach (var t in _trees)
		{
			float s = t.Basis.Scale.Y;
			trunks.Add(new Transform3D(Basis.Identity.Scaled(new Vector3(s, s, s)), t.Origin + Vector3.Up * (1.6f * s)));
			crowns.Add(new Transform3D(Basis.Identity.Scaled(new Vector3(s * 1.15f, s, s * 1.15f)), t.Origin + Vector3.Up * (3.9f * s)));
			crowns.Add(new Transform3D(Basis.Identity.Scaled(new Vector3(s * 0.8f, s * 0.75f, s * 0.8f)), t.Origin + new Vector3(0.6f * s, 4.9f * s, -0.3f * s)));
		}
		Emit(trunks, new CylinderMesh { TopRadius = 0.12f, BottomRadius = 0.2f, Height = 3.2f, RadialSegments = 8 }, _trunkMat, true);
		Emit(crowns, new SphereMesh { Radius = 1.8f, Height = 3.2f, RadialSegments = 12, Rings = 8 }, _leafMat, true);
	}

	private void AddTree(Vector3 basePos, float scale)
	{
		_trees.Add(new Transform3D(Basis.Identity.Scaled(Vector3.One * scale), basePos));
		_static.AddChild(new CollisionShape3D
		{
			Shape = new CylinderShape3D { Radius = 0.22f * scale, Height = 3f },
			Position = basePos + Vector3.Up * 1.5f,
		});
	}

	// ------------------------------------------------------------------ Semáforos e mobiliário

	private void BuildTrafficLights()
	{
		int N = GameData.CityBlocks;
		for (int i = 0; i <= N; i++)
			for (int j = 0; j <= N; j++)
			{
				if (RoadNetwork.Degree(i, j) < 3) continue;
				var tl = new TrafficLight { Name = $"Semaforo_{i}_{j}" };
				AddChild(tl);
				tl.Setup(new Vector2I(i, j), _rng.RandfRange(0, TrafficLight.Cycle));
				for (int d = 0; d < 4; d++)
				{
					// Carros que chegam andando na direção d vêm do cruzamento oposto.
					if (!RoadNetwork.HasRoad(new Vector2I(i, j), RoadNetwork.Opposite(d))) continue;
					tl.AddPole(d);
					var f = RoadNetwork.Dir(d);
					var basePos = RoadNetwork.NodePos(i, j) - f * (GameData.HalfRoad + 1.2f) + RoadNetwork.RightOf(f) * (GameData.HalfRoad + 0.8f);
					_static.AddChild(new CollisionShape3D { Shape = new CylinderShape3D { Radius = 0.14f, Height = 5.6f }, Position = basePos + Vector3.Up * 2.8f });
				}
			}
	}

	private void BuildStreetFurniture()
	{
		int N = GameData.CityBlocks;
		float P = GameData.BlockPitch;
		float h = GameData.HalfRoad;
		const string lampPath = "res://assets/city/streetlight.gltf";
		var lampBounds = ModelUtil.ModelBounds(lampPath);
		float lampScale = 7.2f / lampBounds.Size.Y;
		for (int bx = 0; bx < N; bx++)
			for (int by = 0; by < N; by++)
			{
				float x0 = bx * P + h + 0.6f, x1 = (bx + 1) * P - h - 0.6f;
				float z0 = by * P + h + 0.6f, z1 = (by + 1) * P - h - 0.6f;
				// Um poste de luz e uma árvore por face, longe das esquinas.
				var faces = new (Vector3 pos, Vector3 toRoad)[]
				{
					(new Vector3(bx * P + P * 0.5f, 0, z0), Vector3.Forward),
					(new Vector3(bx * P + P * 0.5f, 0, z1), Vector3.Back),
					(new Vector3(x0, 0, by * P + P * 0.5f), Vector3.Left),
					(new Vector3(x1, 0, by * P + P * 0.5f), Vector3.Right),
				};
				foreach (var (pos, toRoad) in faces)
				{
					var along = toRoad.Cross(Vector3.Up);
					var lampPos = pos + along * 8f + Vector3.Up * GameData.CurbHeight;
					var lamp = ModelUtil.Scene(lampPath).Instantiate<Node3D>();
					AddChild(lamp);
					lamp.Scale = Vector3.One * lampScale;
					// O braço do poste do KayKit aponta para -X: gira para apontar para a rua.
					lamp.Basis = Basis.LookingAt(along, Vector3.Up).Scaled(Vector3.One * lampScale);
					lamp.Position = lampPos;
					_static.AddChild(new CollisionShape3D { Shape = new CylinderShape3D { Radius = 0.15f, Height = 6f }, Position = lampPos + Vector3.Up * 3f });
					AddTree(pos - along * 12f + Vector3.Up * GameData.CurbHeight + toRoad * 0.6f, _rng.RandfRange(0.8f, 1.1f));
				}
			}
	}

	// ------------------------------------------------------------------ Pontos de interesse

	private void AssignPois()
	{
		// Embaralha as vagas de forma determinística.
		for (int k = _slots.Count - 1; k > 0; k--)
		{
			int r = _rng.RandiRange(0, k);
			(_slots[k], _slots[r]) = (_slots[r], _slots[k]);
		}
		var usedBlocks = new HashSet<Vector2I>();
		int cursor = 0;
		Slot Take(bool distinctBlock)
		{
			for (int k = cursor; k < _slots.Count; k++)
			{
				if (distinctBlock && usedBlocks.Contains(_slots[k].Block)) continue;
				var s = _slots[k];
				_slots.RemoveAt(k);
				usedBlocks.Add(s.Block);
				return s;
			}
			var any = _slots[0];
			_slots.RemoveAt(0);
			return any;
		}
		_ = cursor;

		Poi Make(Slot s, PoiKind kind, string name, Color color)
		{
			var poi = new Poi
			{
				Kind = kind, Name = name, Door = s.Door, Facing = s.Facing, Block = s.Block, Color = color,
				Address = $"{RoadNetwork.StreetName(s.Door)}, {100 + _rng.RandiRange(0, 90) * 10}",
			};
			Pois.Add(poi);
			return poi;
		}

		Home = Make(Take(true), PoiKind.Home, "Sua casa", new Color(0.3f, 0.8f, 0.4f));
		Shops.Add(Make(Take(true), PoiKind.BikeShop, "Pedal Brasil - Bicicletas", new Color(0.2f, 0.7f, 1f)));
		Shops.Add(Make(Take(true), PoiKind.MotoShop, "Moto Center Brasil", new Color(1f, 0.45f, 0.1f)));
		Shops.Add(Make(Take(true), PoiKind.DrivingSchool, "Autoescola Via Legal", new Color(0.95f, 0.85f, 0.1f)));
		Shops.Add(Make(Take(true), PoiKind.Workshop, "Oficina do Zé", new Color(0.7f, 0.7f, 0.75f)));
		var foodColors = new[] { new Color(0.9f, 0.2f, 0.15f), new Color(0.95f, 0.6f, 0.1f), new Color(0.6f, 0.2f, 0.7f), new Color(0.15f, 0.6f, 0.3f) };
		for (int k = 0; k < GameData.Restaurants.Length && _slots.Count > 0; k++)
			Restaurants.Add(Make(Take(false), PoiKind.Restaurant, GameData.Restaurants[k], foodColors[k % foodColors.Length]));
		int idx = 0;
		while (_slots.Count > 0)
		{
			var s = Take(false);
			string who = GameData.CustomerNames[idx++ % GameData.CustomerNames.Length];
			Customers.Add(Make(s, PoiKind.Customer, who, Colors.White));
		}
		foreach (var poi in Pois)
			if (poi.Kind != PoiKind.Customer) BuildSign(poi);
	}

	private void BuildSign(Poi poi)
	{
		var root = new Node3D { Name = "Placa" };
		AddChild(root);
		// +Z do nó voltado para a rua.
		root.Basis = Basis.LookingAt(-poi.Facing, Vector3.Up);
		root.Position = poi.Door - poi.Facing * 1.1f + Vector3.Up * 4.2f;
		var board = new MeshInstance3D
		{
			Mesh = new BoxMesh { Size = new Vector3(Mathf.Clamp(poi.Name.Length * 0.42f, 5f, 11f), 1.5f, 0.25f) },
			MaterialOverride = new StandardMaterial3D { AlbedoColor = poi.Color, Roughness = 0.5f, EmissionEnabled = true, Emission = poi.Color, EmissionEnergyMultiplier = 0.25f },
			CastShadow = GeometryInstance3D.ShadowCastingSetting.Off,
		};
		root.AddChild(board);
		root.AddChild(new Label3D
		{
			Text = poi.Name,
			FontSize = 72,
			PixelSize = 0.012f,
			OutlineSize = 10,
			OutlineModulate = new Color(0, 0, 0, 0.6f),
			Modulate = Colors.White,
			Position = new Vector3(0, 0, 0.14f),
		});
		if (poi.Kind is PoiKind.BikeShop or PoiKind.MotoShop or PoiKind.DrivingSchool or PoiKind.Workshop or PoiKind.Home)
		{
			// Anel luminoso na calçada indicando onde entrar.
			var ring = new MeshInstance3D
			{
				Mesh = new TorusMesh { InnerRadius = 1.5f, OuterRadius = 1.8f, Rings = 24, RingSegments = 6 },
				MaterialOverride = new StandardMaterial3D
				{
					AlbedoColor = poi.Color, EmissionEnabled = true, Emission = poi.Color, EmissionEnergyMultiplier = 1.5f,
					ShadingMode = BaseMaterial3D.ShadingModeEnum.Unshaded,
				},
				Position = poi.Door + Vector3.Up * 0.03f,
				Scale = new Vector3(1, 0.05f, 1),
				CastShadow = GeometryInstance3D.ShadowCastingSetting.Off,
			};
			AddChild(ring);
		}
	}

	public Poi NearestShop(Vector3 p, float maxDist)
	{
		Poi best = null;
		float bd = maxDist * maxDist;
		foreach (var s in Pois)
		{
			if (s.Kind is PoiKind.Restaurant or PoiKind.Customer) continue;
			float d = new Vector3(p.X - s.Door.X, 0, p.Z - s.Door.Z).LengthSquared();
			if (d < bd) { bd = d; best = s; }
		}
		return best;
	}
}
