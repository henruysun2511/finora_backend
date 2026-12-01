import { MigrationInterface, QueryRunner } from 'typeorm';

export class AssignUserRoleToSeededUsers1799300000000
  implements MigrationInterface
{
  name = 'AssignUserRoleToSeededUsers1799300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Đảm bảo Role 'USER' tồn tại
    await queryRunner.query(`
      INSERT INTO "roles" ("id", "code", "name", "description", "is_active", "is_sys_admin")
      VALUES (
        uuid_generate_v4(),
        'USER',
        'Người dùng thông thường',
        'Người dùng tiêu chuẩn với quyền thao tác tài chính cá nhân và nhóm',
        true,
        false
      )
      ON CONFLICT ("code") DO UPDATE SET "is_active" = true;
    `);

    // 2. Đảm bảo nhóm quyền SPLIT_EXPENSES_* tồn tại và được gán cho Role 'USER'
    await queryRunner.query(`
      INSERT INTO "permissions" ("code", "name", "resource", "action", "description")
      VALUES
        ('SPLIT_EXPENSES_CREATE', 'Tạo chia tiền', 'split_expenses', 'create', 'Tạo sự kiện chia tiền nhóm'),
        ('SPLIT_EXPENSES_READ', 'Xem chia tiền', 'split_expenses', 'read', 'Xem chi tiết chia tiền nhóm'),
        ('SPLIT_EXPENSES_UPDATE', 'Cập nhật chia tiền', 'split_expenses', 'update', 'Phản hồi, đề xuất lại hoặc điều chỉnh chia tiền nhóm'),
        ('SPLIT_EXPENSES_DELETE', 'Xóa chia tiền', 'split_expenses', 'delete', 'Hủy sự kiện chia tiền nhóm')
      ON CONFLICT ("code") DO NOTHING;
    `);

    await queryRunner.query(`
      INSERT INTO "role_permissions" ("role_id", "permission_id")
      SELECT r.id, p.id
      FROM "roles" r
      CROSS JOIN "permissions" p
      WHERE r.code = 'USER'
        AND p.code IN (
          'SPLIT_EXPENSES_CREATE',
          'SPLIT_EXPENSES_READ',
          'SPLIT_EXPENSES_UPDATE',
          'SPLIT_EXPENSES_DELETE'
        )
      ON CONFLICT ("role_id", "permission_id") DO NOTHING;
    `);

    // 3. Gán vai trò 'USER' cho mọi tài khoản chưa có vai trò nào (bao gồm tài khoản seed sau migration 1798500000000 như minhhoang)
    await queryRunner.query(`
      INSERT INTO "user_roles" ("id", "user_id", "role_id")
      SELECT uuid_generate_v4(), u.id, r.id
      FROM "users" u
      CROSS JOIN "roles" r
      WHERE r.code = 'USER'
        AND NOT EXISTS (
          SELECT 1 FROM "user_roles" ur WHERE ur.user_id = u.id
        )
      ON CONFLICT ("user_id", "role_id") DO NOTHING;
    `);
  }

  public async down(_queryRunner: QueryRunner): Promise<void> {
    // Không gỡ vai trò USER mặc định khi rollback để tránh làm mất quyền người dùng hiện hữu
  }
}
