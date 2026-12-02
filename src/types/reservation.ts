export interface ReservationDetails {
  guestName: string;
  guestEmail: string;
  checkInDate: string;
  checkOutDate: string;
  guestCount: number;
}

export type ReservationField = keyof ReservationDetails;

export interface Reservation {
  id: string;
  message: string;
  details: ReservationDetails;
  status: "pending_confirmation";
  createdAt: string;
}
