using Godot;
using System.Collections.Generic;

namespace EntregadorBR;

/// <summary>Funções auxiliares para carregar modelos 3D e ajustá-los ao tamanho real.</summary>
public static class ModelUtil
{
	private static readonly Dictionary<string, PackedScene> Scenes = new();
	private static readonly Dictionary<string, Aabb> Bounds = new();

	public static PackedScene Scene(string path)
	{
		if (!Scenes.TryGetValue(path, out var ps))
		{
			ps = GD.Load<PackedScene>(path);
			Scenes[path] = ps;
		}
		return ps;
	}

	/// <summary>Caixa envolvente do modelo (em coordenadas do próprio modelo, sem escala extra).</summary>
	public static Aabb ModelBounds(string path)
	{
		if (Bounds.TryGetValue(path, out var b)) return b;
		var inst = Scene(path).Instantiate<Node3D>();
		b = ComputeAabb(inst, Transform3D.Identity, true);
		inst.Free();
		Bounds[path] = b;
		return b;
	}

	public static Aabb ComputeAabb(Node n, Transform3D parent, bool isRoot = false)
	{
		var xf = parent;
		if (n is Node3D n3 && !isRoot) xf = parent * n3.Transform;
		Aabb? acc = null;
		if (n is MeshInstance3D mi && mi.Mesh != null && mi.Visible)
			acc = xf * mi.Mesh.GetAabb();
		foreach (var c in n.GetChildren())
		{
			var cb = ComputeAabb(c, xf);
			if (cb.Size == Vector3.Zero) continue;
			acc = acc == null ? cb : acc.Value.Merge(cb);
		}
		return acc ?? new Aabb();
	}

	/// <summary>
	/// Instancia o modelo dentro de um nó "pivô" já escalado e girado para que o comprimento
	/// (maior dimensão horizontal) fique igual a targetLength, apoiado no chão (y = 0) e centrado.
	/// </summary>
	public static Node3D InstanceFitted(string path, float targetLength, float yawDeg, bool byHeight = false)
	{
		var b = ModelBounds(path);
		float baseSize = byHeight ? b.Size.Y : Mathf.Max(b.Size.X, b.Size.Z);
		float s = targetLength / Mathf.Max(baseSize, 0.0001f);
		var pivot = new Node3D { Name = "Pivot" };
		var inst = Scene(path).Instantiate<Node3D>();
		pivot.AddChild(inst);
		var center = b.GetCenter();
		inst.Position = new Vector3(-center.X, -b.Position.Y, -center.Z);
		pivot.Scale = Vector3.One * s;
		pivot.RotationDegrees = new Vector3(0, yawDeg, 0);
		return pivot;
	}

	public static void SetShadows(Node n, bool on)
	{
		if (n is GeometryInstance3D g)
			g.CastShadow = on ? GeometryInstance3D.ShadowCastingSetting.On : GeometryInstance3D.ShadowCastingSetting.Off;
		foreach (var c in n.GetChildren()) SetShadows(c, on);
	}

	public static IEnumerable<MeshInstance3D> Meshes(Node n)
	{
		if (n is MeshInstance3D mi) yield return mi;
		foreach (var c in n.GetChildren())
			foreach (var m in Meshes(c)) yield return m;
	}

	public static StandardMaterial3D Mat(Color c, float rough = 0.8f, float metal = 0f) =>
		new() { AlbedoColor = c, Roughness = rough, Metallic = metal };
}
