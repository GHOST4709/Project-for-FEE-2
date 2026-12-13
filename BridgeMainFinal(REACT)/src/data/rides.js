// Seed data for the Carpool board (copied 1:1 from the original carpool.html).
const dateFromToday = (daysAhead) => {
  const date = new Date();
  date.setDate(date.getDate() + daysAhead);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
};

export const seedRides = [
  {
    id: 1,
    driverName: 'Aarav M.',
    driverDept: 'Engineering Dept',
    rating: '4.8',
    avatar: 'AM',
    vehicle: '🚗 Hatchback',
    from: 'Sector 17, Chandigarh',
    to: 'Campus North Gate',
    departureDate: dateFromToday(1),
    departureTime: '08:00',
    arrivalTime: '08:45',
    depTime: '08:00 AM',
    arrTime: '08:45 AM',
    seats: 2,
    totalSeats: 2,
    price: '₹50',
  },
  {
    id: 2,
    driverName: 'Priya S.',
    driverDept: 'Design Dept',
    rating: '4.9',
    avatar: 'PS',
    vehicle: '🛵 Scooter',
    from: 'Mohali Phase 7',
    to: 'Campus South Gate',
    departureDate: dateFromToday(1),
    departureTime: '08:15',
    arrivalTime: '08:50',
    depTime: '08:15 AM',
    arrTime: '08:50 AM',
    seats: 1,
    totalSeats: 1,
    price: '₹30',
  },
  {
    id: 3,
    driverName: 'Rohan K.',
    driverDept: 'CS Dept',
    rating: '4.7',
    avatar: 'RK',
    vehicle: '🚘 Sedan',
    from: 'Zirakpur Square',
    to: 'Central Library',
    departureDate: dateFromToday(2),
    departureTime: '07:45',
    arrivalTime: '08:30',
    depTime: '07:45 AM',
    arrTime: '08:30 AM',
    seats: 3,
    totalSeats: 3,
    price: '₹60',
  },
];
