# SMTF Hà Nội — Quy tắc cho agent

Đọc trước: `README.md`, `docs/TICH-HOP.md`, `docs/superpowers/specs/2026-12-20-hanoi-smtf-design.md` (spec) và `PLAN.md` (đang làm mốc nào).

## Lệnh
- `pnpm install` — cài.
- `pnpm check` — cổng kiểm duy nhất (typecheck, lint, test, build, e2e). Chỉ commit khi xanh.
- `pnpm --filter @smtf/web dev` — chạy web.

## Quy tắc cứng
- Chỉ sửa tệp mà task được giao nêu ra.
- Mỗi tệp mã dưới 300 dòng; một tệp một việc.
- `packages/sim` không import DOM, React hay gọi mạng.
- Import tương đối ghi đuôi `.ts`/`.tsx`; không dùng `enum`/`namespace`.
- TDD: test hỏng trước, mã sau.
- Chữ hiển thị tiếng Việt có dấu; tệp UTF-8, LF.
- Không commit `node_modules/`, `dist/`, `.env*`.
- Tối đa 2 vòng sửa sau lần kiểm đầu; quá thì dừng và ghi chẩn đoán vào `PLAN.md`.

## Chạy script TS
Node 24 chạy `.ts` trực tiếp: `node đường/dẫn/script.ts`.
Đã kiểm bằng `pnpm smoke:node` (`scripts/smoke-node.ts` import `@smtf/shared` qua workspace): Node 24.18.1 chạy trực tiếp, không cần `tsx`.
