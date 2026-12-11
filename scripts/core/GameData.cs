using Godot;
using System.Collections.Generic;

namespace EntregadorBR;

/// <summary>Tipos de veículos disponíveis no jogo.</summary>
public enum VehicleKind { Bicycle, EBike, Moto125, Moto160 }

/// <summary>Ficha técnica de um veículo (valores ajustáveis para balancear o jogo).</summary>
public sealed class VehicleDef
{
	public string Id;
	public string Name;
	public string Description;
	public VehicleKind Kind;
	public int Price;
	public bool RequiresCnh;
	public float MaxSpeedKmh;
	public float Acceleration;      // m/s²
	public float BrakeDecel;        // m/s²
	public float CrashSpeedKmh;     // acima disso, uma batida derruba o piloto
	public float DamagePerHit;      // dano por m/s de impacto
	public string ModelPath;
	public float ModelLength;       // comprimento real em metros
	public float ModelYawDeg;       // rotação para o modelo apontar para -Z
	public Color Tint = Colors.White;
	public bool HasBattery;
	public bool Motorized;
	public Vector3 SeatOffset;      // posição do quadril do piloto
	public Vector3 HandleOffset;    // posição do guidão
	public float FootPegHeight;     // altura dos pés

	public float MaxSpeed => MaxSpeedKmh / 3.6f;
}

/// <summary>Dados fixos do jogo: catálogo, nomes da cidade, preços e regras.</summary>
public static class GameData
{
	// --- Cidade ---------------------------------------------------------------------
	/// <summary>Quantidade de quarteirões por lado. Aumente para ter uma cidade maior.</summary>
	public const int CityBlocks = 4;
	public const float BlockPitch = 70f;      // distância entre cruzamentos (m)
	public const float RoadWidth = 10f;       // largura da rua (2 faixas)
	public const float LaneOffset = 2.5f;     // centro da faixa a partir do eixo da rua
	public const float SidewalkWidth = 3.5f;
	public const float CurbHeight = 0.14f;
	public const float StopLineDist = 8.5f;   // distância da faixa de retenção ao centro do cruzamento

	public static float HalfRoad => RoadWidth * 0.5f;
	public static float CitySize => CityBlocks * BlockPitch;

	// --- Economia -------------------------------------------------------------------
	public const int StartMoney = 50;
	public const int CnhPrice = 600;
	public const int CnhRetestFee = 60;
	public const int RepairPricePerPoint = 2;   // R$ por ponto de dano
	public const int FineRedLight = 120;
	public const int FineRedLightBike = 40;
	public const int FineRunOver = 300;
	public const int FineCrash = 150;

	public static readonly VehicleDef[] Vehicles =
	{
		new VehicleDef
		{
			Id = "bike", Name = "Bicicleta Urbana", Kind = VehicleKind.Bicycle, Price = 350,
			Description = "Leve e barata. Ideal para começar. Não precisa de CNH.",
			MaxSpeedKmh = 24, Acceleration = 2.2f, BrakeDecel = 5.5f, CrashSpeedKmh = 15, DamagePerHit = 3f,
			ModelPath = "res://assets/vehicles/bicycle.glb", ModelLength = 1.75f, ModelYawDeg = -90,
			SeatOffset = new Vector3(0, 0.93f, 0.28f), HandleOffset = new Vector3(0, 1.02f, -0.45f), FootPegHeight = 0.35f,
		},
		new VehicleDef
		{
			Id = "ebike", Name = "Bicicleta Elétrica", Kind = VehicleKind.EBike, Price = 1200, HasBattery = true,
			Description = "Motor elétrico limitado a 32 km/h, como manda a lei. Bateria recarrega parada ou na oficina.",
			MaxSpeedKmh = 32, Acceleration = 3.0f, BrakeDecel = 6f, CrashSpeedKmh = 16, DamagePerHit = 3f,
			ModelPath = "res://assets/vehicles/bicycle.glb", ModelLength = 1.8f, ModelYawDeg = -90, Tint = new Color(0.3f, 0.85f, 1f),
			SeatOffset = new Vector3(0, 0.93f, 0.28f), HandleOffset = new Vector3(0, 1.02f, -0.45f), FootPegHeight = 0.35f,
		},
		new VehicleDef
		{
			Id = "moto125", Name = "Moto 125cc", Kind = VehicleKind.Moto125, Price = 3500, RequiresCnh = true, Motorized = true,
			Description = "Baixa cilindrada, econômica e ágil no trânsito. Exige CNH categoria A.",
			MaxSpeedKmh = 90, Acceleration = 4.2f, BrakeDecel = 7.5f, CrashSpeedKmh = 20, DamagePerHit = 2.2f,
			ModelPath = "res://assets/vehicles/kenney/vehicle-motorcycle.glb", ModelLength = 1.95f, ModelYawDeg = 180,
			Tint = new Color(0.85f, 0.15f, 0.15f),
			SeatOffset = new Vector3(0, 0.92f, 0.22f), HandleOffset = new Vector3(0, 1.08f, -0.42f), FootPegHeight = 0.38f,
		},
		new VehicleDef
		{
			Id = "moto160", Name = "Moto 160cc", Kind = VehicleKind.Moto160, Price = 6000, RequiresCnh = true, Motorized = true,
			Description = "Mais potência e estabilidade para entregas longas. Exige CNH categoria A.",
			MaxSpeedKmh = 115, Acceleration = 5.2f, BrakeDecel = 8.5f, CrashSpeedKmh = 22, DamagePerHit = 1.8f,
			ModelPath = "res://assets/vehicles/kenney/vehicle-motorcycle.glb", ModelLength = 2.05f, ModelYawDeg = 180,
			Tint = new Color(0.15f, 0.2f, 0.25f),
			SeatOffset = new Vector3(0, 0.95f, 0.22f), HandleOffset = new Vector3(0, 1.1f, -0.44f), FootPegHeight = 0.4f,
		},
	};

	public static VehicleDef GetVehicle(string id)
	{
		foreach (var v in Vehicles)
			if (v.Id == id) return v;
		return null;
	}

	// --- Nomes ----------------------------------------------------------------------
	public static readonly string[] StreetsX =
	{
		"Rua das Palmeiras", "Rua Sete de Setembro", "Rua da Bahia", "Rua Tiradentes",
		"Rua dos Ipês", "Rua Santos Dumont", "Rua do Comércio", "Rua Rio Branco", "Rua da Aurora",
	};

	public static readonly string[] StreetsZ =
	{
		"Av. Brasil", "Av. Paulista", "Av. Getúlio Vargas", "Av. Atlântica",
		"Av. Amazonas", "Av. Independência", "Av. JK", "Av. das Nações", "Av. Beira-Mar",
	};

	public static readonly string[] Restaurants =
	{
		"Pizzaria Bella Napoli", "Hamburgueria do Chef", "Pastelaria da Feira", "Açaí da Praia",
		"Churrascaria Gaúcha", "Lanchonete Tropical", "Padaria Pão Quente", "Sushi Sakura",
		"Marmitaria da Vó", "Tapiocaria Nordeste",
	};

	public static readonly string[] Foods =
	{
		"2 pizzas grandes", "Combo X-Tudo", "6 pastéis + caldo de cana", "Açaí 700 ml",
		"Marmitex de picanha", "Coxinha e guaraná", "Pão de queijo (12 un.)", "Combinado 30 peças",
		"Feijoada completa", "Tapioca de carne de sol", "Esfirras (10 un.)", "Prato feito",
	};

	public static readonly string[] CustomerNames =
	{
		"Ana", "João", "Maria", "Pedro", "Juliana", "Lucas", "Fernanda", "Rafael", "Camila", "Bruno",
		"Larissa", "Thiago", "Beatriz", "Gustavo", "Patrícia", "Diego", "Aline", "Marcos", "Vanessa", "Felipe",
	};

	public static readonly Color[] SkinTones =
	{
		new(1.00f, 0.87f, 0.77f), new(0.94f, 0.76f, 0.62f), new(0.80f, 0.60f, 0.45f),
		new(0.66f, 0.46f, 0.32f), new(0.50f, 0.33f, 0.22f), new(0.36f, 0.24f, 0.17f),
	};

	public static readonly Color[] ClothColors =
	{
		new(0.92f, 0.92f, 0.92f), new(0.12f, 0.12f, 0.13f), new(0.80f, 0.12f, 0.12f), new(0.10f, 0.35f, 0.75f),
		new(0.10f, 0.55f, 0.25f), new(0.98f, 0.78f, 0.10f), new(0.95f, 0.45f, 0.10f), new(0.45f, 0.20f, 0.60f),
		new(0.20f, 0.25f, 0.40f), new(0.55f, 0.40f, 0.28f),
	};

	public static readonly string[] HatNames = { "Nenhum", "Boné", "Chapéu" };

	// --- Prova da autoescola --------------------------------------------------------
	public sealed class QuizQuestion
	{
		public string Question;
		public string[] Options;
		public int Correct;
	}

	public static readonly QuizQuestion[] CnhQuiz =
	{
		new() { Question = "No semáforo, a luz amarela significa:", Options = new[] { "Acelerar para passar", "Atenção: pare se for seguro", "Pode avançar livremente" }, Correct = 1 },
		new() { Question = "O uso do capacete na motocicleta é:", Options = new[] { "Opcional na cidade", "Obrigatório para piloto e passageiro", "Obrigatório só na estrada" }, Correct = 1 },
		new() { Question = "Na faixa de pedestres sem semáforo, você deve:", Options = new[] { "Buzinar para o pedestre correr", "Dar preferência ao pedestre", "Passar se estiver com pressa" }, Correct = 1 },
		new() { Question = "No Brasil, os veículos circulam:", Options = new[] { "Pela mão direita", "Pela mão esquerda", "Por qualquer lado" }, Correct = 0 },
		new() { Question = "Avançar o sinal vermelho é infração:", Options = new[] { "Leve", "Média", "Gravíssima" }, Correct = 2 },
		new() { Question = "Ao ver uma ambulância com sirene ligada, você deve:", Options = new[] { "Abrir passagem", "Acompanhar de perto", "Ignorar" }, Correct = 0 },
		new() { Question = "Dirigir após ingerir bebida alcoólica:", Options = new[] { "É permitido em pequena quantidade", "É proibido (tolerância zero)", "É permitido à noite" }, Correct = 1 },
		new() { Question = "Bicicleta elétrica no Brasil pode chegar a no máximo:", Options = new[] { "32 km/h", "50 km/h", "80 km/h" }, Correct = 0 },
	};

	/// <summary>Formata em reais (R$ 1.234,56) sem depender de dados de cultura do sistema.</summary>
	public static string Money(float value)
	{
		bool neg = value < 0;
		long cents = (long)Mathf.Round(Mathf.Abs(value) * 100f);
		string ints = (cents / 100).ToString(System.Globalization.CultureInfo.InvariantCulture);
		var sb = new System.Text.StringBuilder();
		for (int i = 0; i < ints.Length; i++)
		{
			if (i > 0 && (ints.Length - i) % 3 == 0) sb.Append('.');
			sb.Append(ints[i]);
		}
		return (neg ? "-R$ " : "R$ ") + sb + "," + (cents % 100).ToString("00", System.Globalization.CultureInfo.InvariantCulture);
	}

	public static string Km(float meters) => meters < 1000
		? $"{Mathf.RoundToInt(meters)} m"
		: (meters / 1000f).ToString("0.0", System.Globalization.CultureInfo.InvariantCulture).Replace('.', ',') + " km";
}
