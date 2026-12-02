import {
  MigrationInterface,
  QueryRunner,
  TableCheck,
  TableForeignKey,
  TableUnique,
} from 'typeorm';

async function dropForeignKeys(
  queryRunner: QueryRunner,
  tableName: string,
): Promise<void> {
  const table = await queryRunner.getTable(tableName);
  if (!table) throw new Error(`Tabela ${tableName} não encontrada.`);
  if (table.foreignKeys.length > 0) {
    await queryRunner.dropForeignKeys(table, table.foreignKeys);
  }
}

async function createForeignKey(
  queryRunner: QueryRunner,
  tableName: string,
  columnNames: string[],
  referencedTableName: string,
  referencedColumnNames: string[],
  onDelete: 'CASCADE' | 'RESTRICT' | 'SET NULL',
): Promise<void> {
  await queryRunner.createForeignKey(
    tableName,
    new TableForeignKey({
      columnNames,
      referencedTableName,
      referencedColumnNames,
      onDelete,
    }),
  );
}

async function dropUnique(
  queryRunner: QueryRunner,
  tableName: string,
  columnNames: string[],
): Promise<void> {
  const table = await queryRunner.getTable(tableName);
  if (!table) throw new Error(`Tabela ${tableName} não encontrada.`);
  const wanted = [...columnNames].sort().join(',');
  const unique = table.uniques.find(
    (candidate) => [...candidate.columnNames].sort().join(',') === wanted,
  );
  if (!unique) {
    throw new Error(
      `Restrição UNIQUE (${columnNames.join(', ')}) não encontrada em ${tableName}.`,
    );
  }
  await queryRunner.dropUniqueConstraint(table, unique);
}

async function dropQuantityCheck(queryRunner: QueryRunner): Promise<void> {
  const table = await queryRunner.getTable('pedido_itens');
  if (!table) throw new Error('Tabela pedido_itens não encontrada.');
  const check = table.checks.find((candidate) =>
    candidate.expression?.includes('"quantidade"'),
  );
  if (!check) {
    throw new Error('CHECK da quantidade não encontrado em pedido_itens.');
  }
  await queryRunner.dropCheckConstraint(table, check);
}

export class ModeloDominio1796167147591 implements MigrationInterface {
  name = 'ModeloDominio1796167147591';
  transaction = true;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);
    await queryRunner.query(
      `INSERT INTO "categorias" ("nome", "tipo")
       VALUES ('Outros', 'material')
       ON CONFLICT ("nome") DO NOTHING`,
    );
    await queryRunner.query(`
      DO $$
      DECLARE
        categoria_outros_tipo text;
        itens_em_multiplas_categorias text;
        itens_com_categoria_incompativel text;
      BEGIN
        SELECT "tipo"::text INTO categoria_outros_tipo
        FROM "categorias" WHERE "nome" = 'Outros';
        IF categoria_outros_tipo <> 'material' THEN
          RAISE EXCEPTION
            'Migração interrompida: a categoria "Outros" existente não é do tipo material.';
        END IF;

        SELECT string_agg(nome, ', ')
        INTO itens_em_multiplas_categorias
        FROM (
          SELECT i."nome" AS nome
          FROM "itens" i
          JOIN "pedido_itens" pi ON pi."itemId" = i."id"
          JOIN "pedidos" p ON p."id" = pi."pedidoId"
          GROUP BY i."id", i."nome"
          HAVING count(DISTINCT p."categoriaId") > 1
        ) itens;
        IF itens_em_multiplas_categorias IS NOT NULL THEN
          RAISE EXCEPTION
            'Migração interrompida: estes itens aparecem em pedidos de categorias diferentes: %',
            itens_em_multiplas_categorias;
        END IF;

        WITH categorias_conhecidas("nomeItem", "nomeCategoria") AS (
          VALUES
            ('Semente de milho', 'Sementes'),
            ('Semente de feijão', 'Sementes'),
            ('Adubo orgânico', 'Adubo'),
            ('Adubo NPK', 'Adubo'),
            ('Enxada', 'Ferramentas'),
            ('Foice', 'Ferramentas'),
            ('Carrinho de mão', 'Ferramentas'),
            ('Serviço de trator', 'Serviço de trator'),
            ('Serviço de patrol', 'Serviço de patrol'),
            ('Declaração de morador', 'Declaração')
        ),
        uso AS (
          SELECT pi."itemId", min(p."categoriaId") AS "categoriaId",
                 count(DISTINCT p."categoriaId") AS "quantidadeCategorias"
          FROM "pedido_itens" pi
          JOIN "pedidos" p ON p."id" = pi."pedidoId"
          GROUP BY pi."itemId"
        )
        SELECT string_agg(i."nome", ', ')
        INTO itens_com_categoria_incompativel
        FROM "itens" i
        JOIN categorias_conhecidas conhecida
          ON conhecida."nomeItem" = i."nome"
        JOIN "categorias" c ON c."nome" = conhecida."nomeCategoria"
        JOIN uso ON uso."itemId" = i."id"
        WHERE uso."quantidadeCategorias" = 1
          AND uso."categoriaId" <> c."id";
        IF itens_com_categoria_incompativel IS NOT NULL THEN
          RAISE EXCEPTION
            'Migração interrompida: estes itens conhecidos são usados em pedidos de outra categoria: %',
            itens_com_categoria_incompativel;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      CREATE TEMP TABLE "_mutirao_item_categoria" AS
      WITH categorias_conhecidas("nomeItem", "nomeCategoria") AS (
        VALUES
          ('Semente de milho', 'Sementes'),
          ('Semente de feijão', 'Sementes'),
          ('Adubo orgânico', 'Adubo'),
          ('Adubo NPK', 'Adubo'),
          ('Enxada', 'Ferramentas'),
          ('Foice', 'Ferramentas'),
          ('Carrinho de mão', 'Ferramentas'),
          ('Serviço de trator', 'Serviço de trator'),
          ('Serviço de patrol', 'Serviço de patrol'),
          ('Declaração de morador', 'Declaração')
      ),
      uso AS (
        SELECT pi."itemId", min(p."categoriaId") AS "categoriaId"
        FROM "pedido_itens" pi
        JOIN "pedidos" p ON p."id" = pi."pedidoId"
        GROUP BY pi."itemId"
        HAVING count(DISTINCT p."categoriaId") = 1
      )
      SELECT i."id" AS "itemId",
             COALESCE(conhecida_categoria."id", uso."categoriaId", outros."id")
               AS "categoriaId"
      FROM "itens" i
      LEFT JOIN categorias_conhecidas conhecida
        ON conhecida."nomeItem" = i."nome"
      LEFT JOIN "categorias" conhecida_categoria
        ON conhecida_categoria."nome" = conhecida."nomeCategoria"
      LEFT JOIN uso ON uso."itemId" = i."id"
      CROSS JOIN "categorias" outros
      WHERE outros."nome" = 'Outros';
    `);

    await queryRunner.query(`
      CREATE TEMP TABLE "_mutirao_categoria_ids" AS
      SELECT "id" AS "oldId", uuid_generate_v4() AS "newId"
      FROM "categorias";
      CREATE TEMP TABLE "_mutirao_item_ids" AS
      SELECT "id" AS "oldId", uuid_generate_v4() AS "newId"
      FROM "itens";
      CREATE TEMP TABLE "_mutirao_pedido_ids" AS
      SELECT "id" AS "oldId", uuid_generate_v4() AS "newId"
      FROM "pedidos";
    `);

    await queryRunner.query(`
      ALTER TABLE "categorias" ADD COLUMN "id_uuid" uuid;
      UPDATE "categorias" t SET "id_uuid" = ids."newId"
      FROM "_mutirao_categoria_ids" ids WHERE t."id" = ids."oldId";

      ALTER TABLE "itens"
        ADD COLUMN "id_uuid" uuid,
        ADD COLUMN "categoriaId_uuid" uuid;
      UPDATE "itens" t
      SET "id_uuid" = item_ids."newId",
          "categoriaId_uuid" = categoria_ids."newId"
      FROM "_mutirao_item_ids" item_ids,
           "_mutirao_item_categoria" item_categoria,
           "_mutirao_categoria_ids" categoria_ids
      WHERE t."id" = item_ids."oldId"
        AND item_categoria."itemId" = t."id"
        AND categoria_ids."oldId" = item_categoria."categoriaId";

      ALTER TABLE "pedidos"
        ADD COLUMN "id_uuid" uuid,
        ADD COLUMN "categoriaId_uuid" uuid;
      UPDATE "pedidos" t
      SET "id_uuid" = pedido_ids."newId",
          "categoriaId_uuid" = categoria_ids."newId"
      FROM "_mutirao_pedido_ids" pedido_ids,
           "_mutirao_categoria_ids" categoria_ids
      WHERE t."id" = pedido_ids."oldId"
        AND t."categoriaId" = categoria_ids."oldId";

      ALTER TABLE "pedido_itens"
        ADD COLUMN "pedidoId_uuid" uuid,
        ADD COLUMN "itemId_uuid" uuid;
      UPDATE "pedido_itens" t
      SET "pedidoId_uuid" = pedido_ids."newId",
          "itemId_uuid" = item_ids."newId"
      FROM "_mutirao_pedido_ids" pedido_ids,
           "_mutirao_item_ids" item_ids
      WHERE t."pedidoId" = pedido_ids."oldId"
        AND t."itemId" = item_ids."oldId";

      ALTER TABLE "historico_status" ADD COLUMN "pedidoId_uuid" uuid;
      UPDATE "historico_status" t
      SET "pedidoId_uuid" = pedido_ids."newId"
      FROM "_mutirao_pedido_ids" pedido_ids
      WHERE t."pedidoId" = pedido_ids."oldId";
    `);

    for (const tableName of [
      'itens',
      'pedidos',
      'pedido_itens',
      'historico_status',
    ]) {
      await dropForeignKeys(queryRunner, tableName);
    }

    await dropUnique(queryRunner, 'pedido_itens', ['pedidoId', 'itemId']);
    await dropQuantityCheck(queryRunner);
    for (const tableName of ['categorias', 'itens', 'pedidos']) {
      await queryRunner.dropPrimaryKey(tableName);
    }

    await queryRunner.query(`
      ALTER TABLE "categorias" DROP COLUMN "id";
      ALTER TABLE "categorias" RENAME COLUMN "id_uuid" TO "id";
      ALTER TABLE "categorias"
        ALTER COLUMN "id" SET DEFAULT uuid_generate_v4(),
        ALTER COLUMN "id" SET NOT NULL;

      ALTER TABLE "itens"
        DROP COLUMN "id",
        DROP COLUMN "categoriaId";
      ALTER TABLE "itens"
        RENAME COLUMN "id_uuid" TO "id";
      ALTER TABLE "itens"
        RENAME COLUMN "categoriaId_uuid" TO "categoriaId";
      ALTER TABLE "itens"
        ALTER COLUMN "id" SET DEFAULT uuid_generate_v4(),
        ALTER COLUMN "id" SET NOT NULL,
        ALTER COLUMN "categoriaId" SET NOT NULL;

      ALTER TABLE "pedidos"
        DROP COLUMN "id",
        DROP COLUMN "categoriaId";
      ALTER TABLE "pedidos" RENAME COLUMN "id_uuid" TO "id";
      ALTER TABLE "pedidos"
        RENAME COLUMN "categoriaId_uuid" TO "categoriaId";
      ALTER TABLE "pedidos"
        ALTER COLUMN "id" SET DEFAULT uuid_generate_v4(),
        ALTER COLUMN "id" SET NOT NULL,
        ALTER COLUMN "categoriaId" SET NOT NULL;

      ALTER TABLE "pedido_itens"
        DROP COLUMN "pedidoId",
        DROP COLUMN "itemId";
      ALTER TABLE "pedido_itens"
        RENAME COLUMN "pedidoId_uuid" TO "pedidoId";
      ALTER TABLE "pedido_itens"
        RENAME COLUMN "itemId_uuid" TO "itemId";
      ALTER TABLE "pedido_itens"
        ALTER COLUMN "pedidoId" SET NOT NULL,
        ALTER COLUMN "itemId" SET NOT NULL,
        ALTER COLUMN "quantidade" DROP NOT NULL,
        ALTER COLUMN "unidade" DROP NOT NULL;

      ALTER TABLE "historico_status" DROP COLUMN "pedidoId";
      ALTER TABLE "historico_status"
        RENAME COLUMN "pedidoId_uuid" TO "pedidoId";
      ALTER TABLE "historico_status"
        ALTER COLUMN "pedidoId" SET NOT NULL;

      ALTER TABLE "usuarios"
        ALTER COLUMN "dataCriacao" TYPE timestamptz
          USING "dataCriacao" AT TIME ZONE current_setting('TIMEZONE');
      ALTER TABLE "pedidos"
        ALTER COLUMN "dataCriacao" TYPE timestamptz
          USING "dataCriacao" AT TIME ZONE current_setting('TIMEZONE'),
        ALTER COLUMN "dataAtualizacao" TYPE timestamptz
          USING "dataAtualizacao" AT TIME ZONE current_setting('TIMEZONE');
      ALTER TABLE "historico_status"
        ALTER COLUMN "data" TYPE timestamptz
          USING "data" AT TIME ZONE current_setting('TIMEZONE');
    `);

    for (const tableName of ['categorias', 'itens', 'pedidos']) {
      await queryRunner.createPrimaryKey(tableName, ['id']);
    }

    await createForeignKey(
      queryRunner,
      'itens',
      ['categoriaId'],
      'categorias',
      ['id'],
      'RESTRICT',
    );
    await createForeignKey(
      queryRunner,
      'pedidos',
      ['categoriaId'],
      'categorias',
      ['id'],
      'RESTRICT',
    );
    await createForeignKey(
      queryRunner,
      'pedidos',
      ['localizacaoId'],
      'localizacoes',
      ['id'],
      'SET NULL',
    );
    await createForeignKey(
      queryRunner,
      'pedidos',
      ['autorId'],
      'usuarios',
      ['id'],
      'RESTRICT',
    );
    await createForeignKey(
      queryRunner,
      'pedido_itens',
      ['pedidoId'],
      'pedidos',
      ['id'],
      'CASCADE',
    );
    await createForeignKey(
      queryRunner,
      'pedido_itens',
      ['itemId'],
      'itens',
      ['id'],
      'RESTRICT',
    );
    await createForeignKey(
      queryRunner,
      'historico_status',
      ['pedidoId'],
      'pedidos',
      ['id'],
      'CASCADE',
    );
    await createForeignKey(
      queryRunner,
      'historico_status',
      ['responsavelId'],
      'usuarios',
      ['id'],
      'RESTRICT',
    );
    await queryRunner.createUniqueConstraint(
      'pedido_itens',
      new TableUnique({ columnNames: ['pedidoId', 'itemId'] }),
    );
    await queryRunner.createCheckConstraint(
      'pedido_itens',
      new TableCheck({
        expression: '"quantidade" IS NULL OR "quantidade" > 0',
      }),
    );

    await queryRunner.query(`
      DROP TABLE "_mutirao_categoria_ids";
      DROP TABLE "_mutirao_item_ids";
      DROP TABLE "_mutirao_pedido_ids";
      DROP TABLE "_mutirao_item_categoria";
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const [{ count: itens }] = (await queryRunner.query(
      `SELECT count(*)::text AS count FROM "itens"`,
    )) as [{ count: string }];
    if (Number(itens) > 0) {
      throw new Error(
        'Rollback interrompido: removeria a categoria atribuída a itens existentes. Exporte ou remapeie os itens antes do rollback.',
      );
    }

    const [{ count: linhasNulas }] = (await queryRunner.query(
      `SELECT count(*)::text AS count
       FROM "pedido_itens"
       WHERE "quantidade" IS NULL OR "unidade" IS NULL`,
    )) as [{ count: string }];
    if (Number(linhasNulas) > 0) {
      throw new Error(
        'Rollback interrompido: pedido_itens contém quantidade/unidade nulas, incompatíveis com o esquema anterior.',
      );
    }

    for (const tableName of [
      'itens',
      'pedidos',
      'pedido_itens',
      'historico_status',
    ]) {
      await dropForeignKeys(queryRunner, tableName);
    }
    await dropUnique(queryRunner, 'pedido_itens', ['pedidoId', 'itemId']);
    await dropQuantityCheck(queryRunner);
    for (const tableName of ['categorias', 'itens', 'pedidos']) {
      await queryRunner.dropPrimaryKey(tableName);
    }

    await queryRunner.query(`
      ALTER TABLE "categorias" ADD COLUMN "id_int" serial;
      ALTER TABLE "itens"
        ADD COLUMN "id_int" serial,
        ADD COLUMN "categoriaId_int" integer;
      ALTER TABLE "pedidos"
        ADD COLUMN "id_int" serial,
        ADD COLUMN "categoriaId_int" integer;
      ALTER TABLE "pedido_itens"
        ADD COLUMN "pedidoId_int" integer,
        ADD COLUMN "itemId_int" integer;
      ALTER TABLE "historico_status" ADD COLUMN "pedidoId_int" integer;

      CREATE TEMP TABLE "_mutirao_categoria_ids_down" AS
        SELECT "id" AS "oldId", "id_int" AS "newId" FROM "categorias";
      CREATE TEMP TABLE "_mutirao_item_ids_down" AS
        SELECT "id" AS "oldId", "id_int" AS "newId" FROM "itens";
      CREATE TEMP TABLE "_mutirao_pedido_ids_down" AS
        SELECT "id" AS "oldId", "id_int" AS "newId" FROM "pedidos";

      UPDATE "itens" t SET "categoriaId_int" = map."newId"
      FROM "_mutirao_categoria_ids_down" map
      WHERE t."categoriaId" = map."oldId";
      UPDATE "pedidos" t SET "categoriaId_int" = map."newId"
      FROM "_mutirao_categoria_ids_down" map
      WHERE t."categoriaId" = map."oldId";
      UPDATE "pedido_itens" t
      SET "pedidoId_int" = pedidos."newId",
          "itemId_int" = itens."newId"
      FROM "_mutirao_pedido_ids_down" pedidos,
           "_mutirao_item_ids_down" itens
      WHERE t."pedidoId" = pedidos."oldId"
        AND t."itemId" = itens."oldId";
      UPDATE "historico_status" t SET "pedidoId_int" = pedidos."newId"
      FROM "_mutirao_pedido_ids_down" pedidos
      WHERE t."pedidoId" = pedidos."oldId";
    `);

    await queryRunner.query(`
      ALTER TABLE "itens" DROP COLUMN "categoriaId";
      ALTER TABLE "itens" DROP COLUMN "id";
      ALTER TABLE "itens" RENAME COLUMN "id_int" TO "id";

      ALTER TABLE "categorias" DROP COLUMN "id";
      ALTER TABLE "categorias" RENAME COLUMN "id_int" TO "id";

      ALTER TABLE "pedidos"
        DROP COLUMN "categoriaId",
        DROP COLUMN "id";
      ALTER TABLE "pedidos"
        RENAME COLUMN "id_int" TO "id";
      ALTER TABLE "pedidos"
        RENAME COLUMN "categoriaId_int" TO "categoriaId";

      ALTER TABLE "pedido_itens"
        DROP COLUMN "pedidoId",
        DROP COLUMN "itemId";
      ALTER TABLE "pedido_itens"
        RENAME COLUMN "pedidoId_int" TO "pedidoId";
      ALTER TABLE "pedido_itens"
        RENAME COLUMN "itemId_int" TO "itemId";

      ALTER TABLE "historico_status" DROP COLUMN "pedidoId";
      ALTER TABLE "historico_status"
        RENAME COLUMN "pedidoId_int" TO "pedidoId";

      ALTER TABLE "usuarios"
        ALTER COLUMN "dataCriacao" TYPE timestamp
          USING "dataCriacao" AT TIME ZONE current_setting('TIMEZONE');
      ALTER TABLE "pedidos"
        ALTER COLUMN "dataCriacao" TYPE timestamp
          USING "dataCriacao" AT TIME ZONE current_setting('TIMEZONE'),
        ALTER COLUMN "dataAtualizacao" TYPE timestamp
          USING "dataAtualizacao" AT TIME ZONE current_setting('TIMEZONE');
      ALTER TABLE "historico_status"
        ALTER COLUMN "data" TYPE timestamp
          USING "data" AT TIME ZONE current_setting('TIMEZONE');

      ALTER TABLE "pedido_itens"
        ALTER COLUMN "quantidade" SET NOT NULL,
        ALTER COLUMN "unidade" SET NOT NULL;

      DROP TABLE "_mutirao_categoria_ids_down";
      DROP TABLE "_mutirao_item_ids_down";
      DROP TABLE "_mutirao_pedido_ids_down";
    `);

    for (const tableName of ['categorias', 'itens', 'pedidos']) {
      await queryRunner.createPrimaryKey(tableName, ['id']);
    }
    await createForeignKey(
      queryRunner,
      'pedidos',
      ['categoriaId'],
      'categorias',
      ['id'],
      'RESTRICT',
    );
    await createForeignKey(
      queryRunner,
      'pedidos',
      ['localizacaoId'],
      'localizacoes',
      ['id'],
      'SET NULL',
    );
    await createForeignKey(
      queryRunner,
      'pedidos',
      ['autorId'],
      'usuarios',
      ['id'],
      'RESTRICT',
    );
    await createForeignKey(
      queryRunner,
      'pedido_itens',
      ['pedidoId'],
      'pedidos',
      ['id'],
      'CASCADE',
    );
    await createForeignKey(
      queryRunner,
      'pedido_itens',
      ['itemId'],
      'itens',
      ['id'],
      'RESTRICT',
    );
    await createForeignKey(
      queryRunner,
      'historico_status',
      ['pedidoId'],
      'pedidos',
      ['id'],
      'CASCADE',
    );
    await createForeignKey(
      queryRunner,
      'historico_status',
      ['responsavelId'],
      'usuarios',
      ['id'],
      'RESTRICT',
    );
    await queryRunner.createUniqueConstraint(
      'pedido_itens',
      new TableUnique({ columnNames: ['pedidoId', 'itemId'] }),
    );
    await queryRunner.createCheckConstraint(
      'pedido_itens',
      new TableCheck({ expression: '"quantidade" > 0' }),
    );
  }
}
