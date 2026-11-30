import dotenv from 'dotenv';
import path from 'path';
import { resetAdminPassword } from '../src/utils/admin-reset.util';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

resetAdminPassword()
  .then((result) => {
    console.log(
      `✅ Admin password reset completed for ${result.email} (${result.role}, ${result.status}).`
    );
  })
  .catch((err) => {
    console.error('❌ Admin password reset failed:', err?.message || err);
    process.exit(1);
  });
