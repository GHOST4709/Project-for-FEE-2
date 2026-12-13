import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import RideCard from '../components/carpool/RideCard';
import RideForm from '../components/carpool/RideForm';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import IconInput from '../components/ui/IconInput';
import Pagination from '../components/ui/Pagination';
import ResourceState, { isRefreshing } from '../components/ui/ResourceState';
import { EmptyCard } from '../components/ui/StateCards';
import { TabList, TabPanel } from '../components/ui/Tabs';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useListQuery } from '../hooks/useListQuery';
import { useResourceFetch } from '../hooks/useResourceFetch';
import { getErrorMessage } from '../services/http';
import { ridesApi } from '../services/api';
import { createRide, deleteRide, fetchRides, updateRide } from '../store/ridesSlice';

const TABS = [
  { id: 'find', label: 'Find a Ride' },
  { id: 'offer', label: 'Offer a Ride' },
  { id: 'requests', label: 'Ride Requests' },
];

export default function CarpoolPage() {
  useDocumentTitle('Bridge — Campus Carpool');

  const dispatch = useDispatch();
  const { items, status, error, page, totalPages, mutation } = useSelector((state) => state.rides);
  const { user } = useAuth();
  const { showToast } = useToast();

  // ---- local UI state ----
  const [tab, setTab] = useState('find');
  const [editingRide, setEditingRide] = useState(null);
  const [rideToDelete, setRideToDelete] = useState(null);
  const [rideRequests, setRideRequests] = useState([]);
  const [requestError, setRequestError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const timerRef = useRef(null);
  useEffect(() => () => clearTimeout(timerRef.current), []);

  useEffect(() => {
    let cancelled = false;
    ridesApi.requests()
      .then(({ data }) => {
        if (!cancelled) {
          setRideRequests(data);
          setRequestError('');
        }
      })
      .catch((loadError) => {
        if (!cancelled) setRequestError(getErrorMessage(loadError));
      });
    return () => { cancelled = true; };
  }, [reloadKey]);

  // ---- search + pagination state -> API request ----
  const { query, params, setFilter, setPage, reset } = useListQuery(
    { from: '', to: '', date: '', time: '', page: 1 },
    { debounceKeys: ['from', 'to'] },
  );
  useResourceFetch(fetchRides, params, reloadKey);
  const reload = () => setReloadKey((key) => key + 1);

  // ---- handlers ----
  const changeTab = (next) => {
    setTab(next);
    if (next === 'find') setEditingRide(null);
  };

  const resetSearch = () => reset();

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    reload();
  };

  const startEdit = (ride) => {
    setEditingRide(ride);
    setTab('offer');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /** Create or update. Returns true on success so the form knows it can clear itself. */
  const handlePublish = async (values) => {
    const body = {
      from: values.pickup.trim(),
      to: values.drop.trim(),
      departureDate: values.departureDate,
      departureTime: values.departureTime,
      arrivalTime: values.arrivalTime,
      seats: parseInt(values.seats, 10),
      price: `₹${values.price}`,
      vehicle: values.vehicle === 'Scooter' ? '🛵 Scooter' : `🚗 ${values.vehicle}`,
    };

    try {
      if (editingRide) {
        await dispatch(updateRide({ id: editingRide.id, body })).unwrap();
        showToast('Ride updated successfully!');
        setEditingRide(null);
        setTab('find');
        reload();
      } else {
        await dispatch(
          createRide({
            ...body,
            driverName: user.name,
            driverDept: 'Your Dept',
            rating: '5.0',
            avatar: user.initials,
            ownerEmail: user.email,
          }),
        ).unwrap();
        showToast('Ride offer published successfully!');

        // Brief pause (as before) so the toast is seen, then show the full board with the new ride on top.
        timerRef.current = setTimeout(() => {
          setTab('find');
          reset();
          reload();
        }, 1000);
      }
      return true;
    } catch (message) {
      showToast(typeof message === 'string' ? message : 'Could not save the ride. Please try again.');
      return false;
    }
  };

  const handleRideRequest = async (ride, isCancel) => {
    try {
      if (isCancel) await ridesApi.cancelRequest(ride.id);
      else await ridesApi.request(ride.id);
      reload();
      return { ok: true };
    } catch (requestError) {
      return { ok: false, message: getErrorMessage(requestError) };
    }
  };

  const handleRequestResponse = async (request, action) => {
    try {
      await ridesApi.respondToRequest(request.rideId, request.id, action);
      showToast(action === 'accept' ? 'Ride request accepted; one seat is now reserved.' : 'Ride request declined.');
      reload();
    } catch (responseError) {
      showToast(getErrorMessage(responseError));
    }
  };

  const confirmDelete = async () => {
    try {
      await dispatch(deleteRide(rideToDelete.id)).unwrap();
      showToast('Ride deleted');
      reload();
    } catch (message) {
      showToast(typeof message === 'string' ? message : 'Could not delete the ride.');
    } finally {
      setRideToDelete(null);
    }
  };

  const refreshing = isRefreshing(status, items.length);

  return (
    <main className="carpool-container">
      {/* Page Title Header */}
      <section className="carpool-head">
        <p className="section-eyebrow">01 / CAMPUS RIDES</p>
        <h1>Find or Offer a Ride</h1>
        <TabList tabs={TABS} active={tab} onChange={changeTab} idPrefix="tab" />
      </section>

      {/* Find a Ride */}
      <TabPanel id="view-find" active={tab === 'find'}>
        <div className="carpool-search-card">
          <form id="carpool-search-form" className="search-grid" onSubmit={handleSearchSubmit}>
            <IconInput
              id="search-from"
              label="From"
              icon="📍"
              type="text"
              placeholder="e.g. Chandigarh"
              value={query.from}
              onChange={(event) => setFilter({ from: event.target.value })}
            />
            <IconInput
              id="search-to"
              label="To"
              icon="🎓"
              type="text"
              placeholder="e.g. Campus North Gate"
              value={query.to}
              onChange={(event) => setFilter({ to: event.target.value })}
            />
            <IconInput
              id="search-date"
              label="Date"
              icon="📅"
              type="date"
              value={query.date}
              onChange={(event) => setFilter({ date: event.target.value })}
            />
            <IconInput
              id="search-time"
              label="After"
              icon="🕒"
              type="time"
              value={query.time}
              onChange={(event) => setFilter({ time: event.target.value })}
            />
            <button type="submit" className="btn btn-primary search-btn" aria-label="Search Rides">
              <span>🔍</span>
            </button>
          </form>
        </div>

        <div id="rides-container" className={`rides-grid${refreshing ? ' is-refreshing' : ''}`}>
          <ResourceState
            status={status}
            error={error}
            count={items.length}
            onRetry={reload}
            loadingMessage="Finding rides…"
            empty={
              <EmptyCard
                icon="🚫"
                title="No Rides Available"
                message="No student drivers match your exact search location. Try clearing your filters or offering a ride yourself!"
                actionLabel="Show All Rides"
                onAction={resetSearch}
              />
            }
          >
            {items.map((ride) => (
              <RideCard
                key={ride.id}
                ride={ride}
                requestStatus={rideRequests.find((item) => item.direction === 'outgoing' && item.rideId === String(ride.id))?.status}
                onRequest={handleRideRequest}
                isOwner={
                  ride.ownerId != null
                    ? String(ride.ownerId) === String(user.id)
                    : Boolean(ride.ownerEmail) && ride.ownerEmail === user.email
                }
                onEdit={startEdit}
                onDelete={setRideToDelete}
              />
            ))}
          </ResourceState>
        </div>

        <Pagination page={page} totalPages={totalPages} onChange={setPage} />
      </TabPanel>

      <TabPanel id="view-requests" active={tab === 'requests'}>
        <section className="ride-requests-section" aria-live="polite">
          <div className="ride-requests-heading">
            <h2>Ride requests</h2>
            <p>Track rides you requested and review requests from riders on your offers.</p>
          </div>
          {requestError && <div className="community-error" role="alert"><span>{requestError}</span><button type="button" className="btn btn-ghost btn-sm" onClick={reload}>Try again</button></div>}
          {!requestError && rideRequests.length === 0 ? <EmptyCard icon="🚗" title="No ride requests yet" message="Requests you send and receive will appear here." /> : (
            <div className="ride-requests-list">
              {rideRequests.map((request) => (
                <article className="ride-request-row" key={`${request.direction}-${request.id}`}>
                  <div className="ride-request-copy">
                    <span className={`ride-request-direction ${request.direction}`}>{request.direction === 'incoming' ? 'Incoming request' : 'Your request'}</span>
                    <h3>{request.direction === 'incoming' ? request.riderName : request.driverName}</h3>
                    <p>{request.from} → {request.to}</p>
                    <p className="meta">{request.departureDate} · {request.depTime} · {request.seats} seat{request.seats === 1 ? '' : 's'} available</p>
                  </div>
                  <span className={`ride-request-status ${request.status}`}>{request.status}</span>
                  <div className="ride-request-actions">
                    {request.direction === 'incoming' && request.status === 'pending' && <>
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => handleRequestResponse(request, 'accept')}>Accept &amp; reserve</button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleRequestResponse(request, 'decline')}>Decline</button>
                    </>}
                    {request.direction === 'outgoing' && ['pending', 'accepted'].includes(request.status) && <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleRideRequest({ id: request.rideId }, true)}>Cancel request</button>}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </TabPanel>

      {/* Offer a Ride (also used to edit one of your own rides) */}
      <TabPanel id="view-offer" active={tab === 'offer'}>
        <RideForm
          key={editingRide ? editingRide.id : 'new'}
          ride={editingRide}
          onSubmit={handlePublish}
          onCancel={() => changeTab('find')}
        />
      </TabPanel>

      <ConfirmDialog
        open={Boolean(rideToDelete)}
        title="Delete this ride?"
        message={rideToDelete ? `Your ride from ${rideToDelete.from} to ${rideToDelete.to} will be removed from the board.` : ''}
        busy={mutation === 'loading'}
        onConfirm={confirmDelete}
        onCancel={() => setRideToDelete(null)}
      />
    </main>
  );
}
