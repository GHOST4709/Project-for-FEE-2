import { useToast } from '../../context/ToastContext';

/** One ride on the board; request status comes from the persisted ride requests. */
export default function RideCard({ ride, isOwner, requestStatus, onRequest, onEdit, onDelete }) {
  const { showToast } = useToast();
  const requested = requestStatus === 'pending' || requestStatus === 'accepted';
  const handleRequest = async () => {
    const result = await onRequest(ride, requested);
    if (!result?.ok) showToast(result?.message || 'Could not update your ride request.');
    else showToast(requested ? 'Ride request cancelled.' : `Ride requested with ${ride.driverName}!`);
  };

  return (
    <article className="ride-card">
      <div className="ride-card-header">
        <div className="driver-info">
          <div className={`driver-avatar ${ride.id % 2 === 0 ? 'alt-avatar' : ''}`}>{ride.avatar}</div>
          <div>
            <h3 className="driver-name">{ride.driverName}</h3>
            <p className="driver-meta">
              ⭐ {ride.rating} • {ride.driverDept}
            </p>
          </div>
        </div>
        <span className="vehicle-badge">{ride.vehicle}</span>
      </div>

      <div className="route-timeline">
        <div className="stop-point start">
          <div className="point-dot" />
          <div className="point-details">
            <span className="location-name">{ride.from}</span>
            <span className="location-time">{ride.depTime}</span>
          </div>
        </div>
        <div className="timeline-line" />
        <div className="stop-point end">
          <div className="point-dot" />
          <div className="point-details">
            <span className="location-name">{ride.to}</span>
            <span className="location-time">{ride.arrTime}</span>
          </div>
        </div>
      </div>

      {ride.departureDate && <p className="ride-date">📅 {new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${ride.departureDate}T00:00:00Z`))}</p>}

      <div className="ride-card-footer">
        <div className="ride-details-row">
          <span className="detail-item">
            💺{' '}
            <strong>
              {ride.seats} seat{ride.seats > 1 ? 's' : ''}
            </strong>{' '}
            left
          </span>
          <span className="detail-item price-tag">
            💵 <strong>{ride.price}</strong>
          </span>
        </div>
        {!isOwner && requestStatus !== 'declined' && <button type="button" className={`btn btn-primary rsvp-ride-btn${requested ? ' requested' : ''}`} disabled={ride.seats <= 0 && !requested} onClick={handleRequest}>
          {requestStatus === 'pending' ? 'Cancel Pending Request' : requestStatus === 'accepted' ? 'Cancel Confirmed Seat' : ride.seats <= 0 ? 'No seats available' : 'Request Ride →'}
        </button>}
        {!isOwner && requestStatus === 'declined' && <button type="button" className="btn btn-ghost rsvp-ride-btn" disabled={ride.seats <= 0} onClick={handleRequest}>Request Again</button>}
      </div>

      {isOwner && (
        <div className="ride-owner-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onEdit(ride)}>
            Edit
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onDelete(ride)}>
            Delete
          </button>
        </div>
      )}
    </article>
  );
}
