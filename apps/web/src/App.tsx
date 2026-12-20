import { PCU } from '@smtf/shared';

const vi = new Intl.NumberFormat('vi-VN');

export function App() {
  return (
    <main>
      <h1>SMTF Hà Nội — Trung tâm mô phỏng</h1>
      <p>Xe máy = {vi.format(PCU.motorbike)} PCU</p>
    </main>
  );
}
