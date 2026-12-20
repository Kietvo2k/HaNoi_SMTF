import { toPcu } from '@smtf/shared';

const value = toPcu({ motorbike: 10, car: 1 });
if (value !== 4) throw new Error(`Kỳ vọng 4 PCU, nhận ${value}`);
console.log('Node chạy .ts qua workspace: OK');
