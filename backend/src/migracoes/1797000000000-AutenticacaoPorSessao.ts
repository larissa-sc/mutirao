import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Autenticação por sessão com cookie (substitui o login pelo Firebase).
 *
 * - usuarios: sai `firebaseUid`, entra `senhaHash` (Argon2id).
 * - sessoes: tabela das sessões (formato do connect-pg-simple).
 *
 * Usuários que já existem não têm senha. Em vez de apagá-los, a coluna entra
 * opcional, recebe o marcador "!" (que não é um hash válido: o login nunca
 * confere) e só depois vira NOT NULL. O seed ou o cadastro definem a senha.
 */
export class AutenticacaoPorSessao1797000000000 implements MigrationInterface {
  name = 'AutenticacaoPorSessao1797000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "usuarios" ADD "senhaHash" character varying(255)`,
    );
    await queryRunner.query(
      `UPDATE "usuarios" SET "senhaHash" = '!' WHERE "senhaHash" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "usuarios" ALTER COLUMN "senhaHash" SET NOT NULL`,
    );

    await queryRunner.query(
      `ALTER TABLE "usuarios" DROP CONSTRAINT "UQ_c51e8744218e37acb402c7a751c"`,
    );
    await queryRunner.query(`ALTER TABLE "usuarios" DROP COLUMN "firebaseUid"`);

    await queryRunner.query(
      `CREATE TABLE "sessoes" (
        "sid" character varying NOT NULL,
        "sess" json NOT NULL,
        "expire" timestamp(6) NOT NULL,
        CONSTRAINT "PK_sessoes" PRIMARY KEY ("sid")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_sessoes_expire" ON "sessoes" ("expire")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_sessoes_expire"`);
    await queryRunner.query(`DROP TABLE "sessoes"`);

    await queryRunner.query(
      `ALTER TABLE "usuarios" ADD "firebaseUid" character varying(128)`,
    );
    await queryRunner.query(
      `UPDATE "usuarios" SET "firebaseUid" = 'legado-' || "id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "usuarios" ALTER COLUMN "firebaseUid" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "usuarios" ADD CONSTRAINT "UQ_c51e8744218e37acb402c7a751c" UNIQUE ("firebaseUid")`,
    );
    await queryRunner.query(`ALTER TABLE "usuarios" DROP COLUMN "senhaHash"`);
  }
}
