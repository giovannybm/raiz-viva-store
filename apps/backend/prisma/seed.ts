import 'dotenv/config';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';

export const SEED_PRODUCTS = [
  {
    slug: 'ashwagandha-ksm66',
    name: 'Ashwagandha KSM-66 Orgánica',
    description:
      'Extracto estandarizado de raíz completa de Ashwagandha (Withania somnifera) de espectro completo, cultivada orgánicamente para apoyar el equilibrio frente al estrés cotidiano, la claridad mental y el descanso reparador.',
    category: 'Adaptógenos',
    certifications: ['Orgánico', 'Vegano', 'Sin Gluten', 'No-GMO'],
    activeIngredients: 'Extracto de raíz de Ashwagandha KSM-66 (600 mg, 5% withanólidos)',
    dosage: 'Tomar 2 cápsulas vegetales al día con alimentos o agua tibia.',
    batchNumber: 'RV-2026-001',
    presentation: 'Frasco de vidrio ámbar x 60 cápsulas vegetales (500 mg)',
    imageUrl: '/images/products/ashwagandha-ksm66.svg',
    priceCents: 8_900_000,
    stock: 24,
  },
  {
    slug: 'melena-de-leon-organica',
    name: 'Melena de León Orgánica',
    description:
      'Extracto dual de cuerpo fructífero de Hericium erinaceus rico en beta-glucanos y hericenonas naturales, formulado para respaldar la concentración, la memoria y la salud cognitiva diaria.',
    category: 'Adaptógenos',
    certifications: ['Orgánico', 'Vegano', 'Sin Gluten', 'Cuerpo Fructífero 100%'],
    activeIngredients: 'Extracto dual de Hericium erinaceus (1000 mg, >30% beta-glucanos)',
    dosage: 'Mezclar 1 cucharadita (2 g) en café, té o batido matutino.',
    batchNumber: 'RV-2026-002',
    presentation: 'Frasco de vidrio ámbar x 90 g en polvo fino',
    imageUrl: '/images/products/melena-de-leon-organica.svg',
    priceCents: 9_800_000,
    stock: 3,
  },
  {
    slug: 'te-matcha-ceremonial',
    name: 'Té Matcha Ceremonial Uji',
    description:
      'Hojas jóvenes de Camellia sinensis cultivadas a la sombra y molidas lentamente en piedra granítica. Ofrece energía serena sostenida gracias a su sinergia natural de L-teanina y catequinas.',
    category: 'Infusiones & Té',
    certifications: ['Orgánico', 'Vegano', 'Grado Ceremonial', 'Primera Cosecha'],
    activeIngredients: 'Polvo puro de té verde Matcha 100% orgánico (L-teanina y EGCG)',
    dosage: 'Batir 1/2 cucharadita (1.5 g) en 70 ml de agua a 75 °C con batidor de bambú.',
    batchNumber: 'RV-2026-003',
    presentation: 'Lata hermética reutilizable x 50 g',
    imageUrl: '/images/products/te-matcha-ceremonial.svg',
    priceCents: 11_500_000,
    stock: 18,
  },
  {
    slug: 'infusion-manzanilla-lavanda',
    name: 'Infusión Manzanilla & Lavanda',
    description:
      'Mezcla artesanal de flores enteras de manzanilla dulce, lavanda andina y hojas de toronjil secadas lentamente a la sombra para acompañar rituales nocturnos de calma y digestión ligera.',
    category: 'Infusiones & Té',
    certifications: ['Orgánico', 'Vegano', 'Libre de Cafeína', 'Cosecha Sostenible'],
    activeIngredients: 'Flores de Matricaria chamomilla, Lavandula angustifolia y Melissa officinalis',
    dosage: 'Infusionar 1 cucharada en 250 ml de agua recién hervida durante 5–7 minutos.',
    batchNumber: 'RV-2026-004',
    presentation: 'Bolsa compostable con cierre hermético x 80 g (40 tazas)',
    imageUrl: '/images/products/infusion-manzanilla-lavanda.svg',
    priceCents: 3_800_000,
    stock: 32,
  },
  {
    slug: 'magnesio-bisglicinato',
    name: 'Magnesio Bisglicinato Quelado',
    description:
      'Magnesio elemental quelado con glicina de alta biodisponibilidad y máxima suavidad digestiva. Ideal para la relajación muscular, el sistema nervioso y la calidad del sueño.',
    category: 'Minerales',
    certifications: ['Vegano', 'Sin Gluten', 'Sin Estearato de Magnesio', 'Alta Absorción'],
    activeIngredients: 'Bisglicinato de magnesio tamponado (300 mg de magnesio elemental por porción)',
    dosage: 'Tomar 2 cápsulas vegetales 45 minutos antes de dormir.',
    batchNumber: 'RV-2026-005',
    presentation: 'Frasco de vidrio ámbar x 90 cápsulas vegetales',
    imageUrl: '/images/products/magnesio-bisglicinato.svg',
    priceCents: 7_400_000,
    stock: 28,
  },
  {
    slug: 'zinc-quelado-vitamina-c',
    name: 'Zinc Quelado + Vitamina C Camu Camu',
    description:
      'Fórmula sinérgica que combina picolinato y bisglicinato de zinc con vitamina C natural de camu camu amazónico para fortalecer las defensas y la salud de la piel.',
    category: 'Minerales',
    certifications: ['Vegano', 'Sin Gluten', 'Sin Azúcar Añadido', 'No-GMO'],
    activeIngredients: 'Zinc quelado (15 mg) y extracto orgánico de Camu Camu (250 mg Vitamina C)',
    dosage: 'Tomar 1 cápsula diaria junto con el desayuno o almuerzo.',
    batchNumber: 'RV-2026-006',
    presentation: 'Frasco de vidrio ámbar x 60 cápsulas vegetales',
    imageUrl: '/images/products/zinc-quelado-vitamina-c.svg',
    priceCents: 5_200_000,
    stock: 15,
  },
  {
    slug: 'aceite-esencial-eucalipto',
    name: 'Aceite Esencial de Eucalipto Puro',
    description:
      'Aceite esencial 100% puro y quimiotipado obtenido por destilación al vapor de hojas frescas de Eucalyptus globulus. Refresca el ambiente y despeja las vías respiratorias en aromaterapia.',
    category: 'Aceites & Extractos',
    certifications: ['100% Puro', 'Vegano', 'Destilado al Vapor', 'Sin Diluyentes'],
    activeIngredients: 'Aceite esencial puro de Eucalyptus globulus (>80% 1,8-cineol)',
    dosage: 'Agregar 4–6 gotas en difusor ultrasónico o diluir 2 gotas en aceite portador.',
    batchNumber: 'RV-2026-007',
    presentation: 'Frasco gotero de vidrio ámbar x 30 ml',
    imageUrl: '/images/products/aceite-esencial-eucalipto.svg',
    priceCents: 4_600_000,
    stock: 20,
  },
  {
    slug: 'extracto-curcuma-pimienta-negra',
    name: 'Extracto de Cúrcuma & Pimienta Negra',
    description:
      'Tintura botánica concentrada de rizoma fresco de cúrcuma orgánica potenciada con piperina natural de pimienta negra para optimizar la absorción de curcuminoides y apoyar el confort articular.',
    category: 'Aceites & Extractos',
    certifications: ['Orgánico', 'Vegano', 'Sin Alcohol', 'Extracción en Frío'],
    activeIngredients: 'Extracto hidro-glicerinado de Curcuma longa (95% curcuminoides) y Piper nigrum',
    dosage: 'Diluir 1 gotero (1 ml) en agua tibia o bebida vegetal 1 a 2 veces al día.',
    batchNumber: 'RV-2026-008',
    presentation: 'Frasco gotero de vidrio ámbar x 60 ml',
    imageUrl: '/images/products/extracto-curcuma-pimienta-negra.svg',
    priceCents: 6_900_000,
    stock: 2,
  },
  {
    slug: 'miel-cruda-bosque-andino',
    name: 'Miel Cruda de Bosque Andino',
    description:
      'Miel multifloral cruda, sin filtrar y sin pasteurizar, cosechada en pequeños apiarios de alta montaña en Boyacá. Conserva intactos su polen, enzimas vivas y notas florales silvestres.',
    category: 'Despensa Viva',
    certifications: ['Cruda Sin Filtrar', 'Apicultura Regenerativa', 'Origen Boyacá', 'Sin Gluten'],
    activeIngredients: '100% miel cruda multifloral de bosque altoandino',
    dosage: 'Disfrutar 1 cucharada sola, en infusiones tibias o sobre frutas y avena.',
    batchNumber: 'RV-2026-009',
    presentation: 'Frasco de vidrio reciclable x 500 g',
    imageUrl: '/images/products/miel-cruda-bosque-andino.svg',
    priceCents: 5_800_000,
    stock: 0,
  },
  {
    slug: 'semillas-chia-organica',
    name: 'Semillas de Chía Orgánica Negra',
    description:
      'Semillas enteras de Salvia hispanica de cultivo ecológico, fuente vegetal concentrada de ácidos grasos Omega-3 (ALA), fibra soluble prebiótica y proteína completa.',
    category: 'Despensa Viva',
    certifications: ['Orgánico', 'Vegano', 'Sin Gluten', 'Fuente de Omega-3'],
    activeIngredients: '100% semillas enteras de Salvia hispanica orgánica',
    dosage: 'Hidratar 2 cucharadas (25 g) en agua, leche vegetal o yogur durante 15 minutos.',
    batchNumber: 'RV-2026-010',
    presentation: 'Bolsa kraft resellable x 450 g',
    imageUrl: '/images/products/semillas-chia-organica.svg',
    priceCents: 3_500_000,
    stock: 35,
  },
];

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is required to seed the database');
  }

  const pool = new Pool({ connectionString });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  try {
    for (const product of SEED_PRODUCTS) {
      await prisma.product.upsert({
        where: { slug: product.slug },
        update: product,
        create: product,
      });
    }
    console.log(`Seeded ${SEED_PRODUCTS.length} Raíz Viva natural products successfully.`);
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((error) => {
  console.error('Error seeding Raíz Viva database:', error);
  process.exit(1);
});
