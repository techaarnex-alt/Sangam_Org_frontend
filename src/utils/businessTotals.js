export const zone = { timeZone: 'Asia/Kolkata' };
export const today = () => new Date().toLocaleDateString('sv-SE', zone);
export const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format;
export const sum = rows => rows.reduce((total, row) => total + Math.round(row.amount * 100), 0) / 100;
