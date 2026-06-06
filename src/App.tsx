import { useState, useEffect, useMemo } from 'react';
import { ActiveTab, FleetUnit, Incident, EmergencyType, UnitStatus } from './types';
import { 
  INITIAL_FLEET_UNITS, 
  INITIAL_INCIDENTS, 
  BENGALURU_STATIONS,
  EMERGENCY_DETAILS 
} from './data';
import MapView from './components/MapView';
import NewDispatchForm from './components/NewDispatchForm';
import FleetView from './components/FleetView';
import LogsView from './components/LogsView';

export default function App() {
  // --- Persistent Storage State Layers ---
  const [fleetUnits, setFleetUnits] = useState<FleetUnit[]>(() => {
    const local = localStorage.getItem('resq_fleet_units');
    return local ? JSON.parse(local) : INITIAL_FLEET_UNITS;
  });

  const [incidents, setIncidents] = useState<Incident[]>(() => {
    const local = localStorage.getItem('resq_incidents');
    return local ? JSON.parse(local) : INITIAL_INCIDENTS;
  });

  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    const local = localStorage.getItem('resq_active_tab');
    return (local as ActiveTab) || 'MAP';
  });

  // --- UI Layout / Workflow States ---
  const [showingDispatchForm, setShowingDispatchForm] = useState(false);
  const [prefilledCoordinates, setPrefilledCoordinates] = useState('12.9716, 77.5946');
  const [prefilledWard, setPrefilledWard] = useState('Ward 162 - Shivajinagar');
  const [preselectedUnitId, setPreselectedUnitId] = useState<string | null>(null);

  // Decorative atmospheric state triggers
  const [logsAtmosphere, setLogsAtmosphere] = useState<string[]>([]);
  const [simulatingIncomingCall, setSimulatingIncomingCall] = useState<Incident | null>(null);

  // Live ticking operational dispatch clock
  const [realTimeStr, setRealTimeStr] = useState('12:48');

  // Triggering synchronisation effects to local persistence keys
  useEffect(() => {
    localStorage.setItem('resq_fleet_units', JSON.stringify(fleetUnits));
  }, [fleetUnits]);

  useEffect(() => {
    localStorage.setItem('resq_incidents', JSON.stringify(incidents));
  }, [incidents]);

  useEffect(() => {
    localStorage.setItem('resq_active_tab', activeTab);
  }, [activeTab]);

  // Real-time ticking dispatch clock matching Bengaluru/user location style
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const hrs = now.getHours().toString().padStart(2, '0');
      const mins = now.getMinutes().toString().padStart(2, '0');
      setRealTimeStr(`${hrs}:${mins}`);
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  // --- Real-time Operations Automation Loop ---
  // Occasionally simulate ticking seconds, vehicles changing locations or clearing issues
  useEffect(() => {
    const interval = setInterval(() => {
      // 1. Tick down ETAs for active incidents and auto-resolve they hit negative
      setIncidents((prevIncidents) => {
        let changed = false;
        const updated = prevIncidents.map((inc) => {
          if (inc.status === 'ACTIVE') {
            const currentCreatedTime = new Date(inc.createdAt).getTime();
            const secElapsed = Math.round((Date.now() - currentCreatedTime) / 1000);
            const remaining = inc.etaInSeconds - secElapsed;

            if (secElapsed >= inc.etaInSeconds) {
              // Automatically resolve if timer expired
              changed = true;
              
              // Free up the assigned unit in the fleet roster!
              if (inc.unitId) {
                setFleetUnits((prevFleet) => 
                  prevFleet.map(unit => 
                    unit.id === inc.unitId 
                      ? { 
                          ...unit, 
                          status: 'AVAILABLE', 
                          lastUpdatedMinutesAgo: 1, 
                          coordinates: inc.coordinates, // Unit is now located at incident scene
                        } 
                      : unit
                  )
                );
              }

              return {
                ...inc,
                status: 'RESOLVED' as const,
                report: `${inc.type} Incident successfully fully stabilized and handled. Responding crew signed off. Patient cleared for clinical handoff. Coordinates ${inc.coordinates}.`,
              };
            }
          }
          return inc;
        });
        return changed ? updated : prevIncidents;
      });

      // 2. Add dynamic movement noise for offline or dispatched vehicles coordinates to simulate telematics
      setFleetUnits((prevUnits) => {
        return prevUnits.map((u) => {
          if (u.status === 'DISPATCHED' || u.status === 'RETURNING') {
            // Add a minute multiplier or tiny variance coordinates micro move
            const [lat, lng] = u.coordinates.split(',').map(Number);
            const dLat = (Math.random() - 0.5) * 0.0008;
            const dLng = (Math.random() - 0.5) * 0.0008;
            return {
              ...u,
              coordinates: `${(lat + dLat).toFixed(4)}, ${(lng + dLng).toFixed(4)}`,
              lastUpdatedMinutesAgo: Math.max(1, u.lastUpdatedMinutesAgo - 1),
            };
          }
          return u;
        });
      });
    }, 12000);

    return () => clearInterval(interval);
  }, []);

  // --- Memoized Active Operational Summaries ---
  const counts = useMemo(() => {
    const active = incidents.filter(i => i.status === 'ACTIVE').length;
    const available = fleetUnits.filter(f => f.status === 'AVAILABLE').length;
    const dispatched = fleetUnits.filter(f => f.status === 'DISPATCHED').length;
    return { active, available, dispatched };
  }, [incidents, fleetUnits]);

  const availableUnitsList = useMemo(() => {
    return fleetUnits.filter(f => f.status === 'AVAILABLE');
  }, [fleetUnits]);

  // --- Dispatch Submission Trigger Handlers ---
  const handleDeployDispatch = (data: {
    type: EmergencyType;
    severity: number;
    coordinates: string;
    location: string;
    unitId: string;
  }) => {
    const newId = (1000 + incidents.length + 1).toString().substring(1); // e.g. "9983"
    const newIncident: Incident = {
      id: newId,
      type: data.type,
      severity: data.severity,
      location: data.location,
      coordinates: data.coordinates,
      status: 'ACTIVE',
      etaInSeconds: 240 + Math.round(data.severity * 35), // dynamic ETA based on severity severity
      unitId: data.unitId,
      alternatives: Math.max(0, 4 - Math.floor(data.severity / 2)),
      createdAt: new Date().toISOString(),
    };

    // Update coordinates and status of the assigned fleet unit
    setFleetUnits((prev) => 
      prev.map(unit => 
        unit.id === data.unitId 
          ? { 
              ...unit, 
              status: 'DISPATCHED', 
              location: data.location, 
              coordinates: data.coordinates,
              dailyDispatches: unit.dailyDispatches + 1,
              lastUpdatedMinutesAgo: 1,
            } 
          : unit
      )
    );

    setIncidents(prev => [...prev, newIncident]);
    setShowingDispatchForm(false);
    setActiveTab('LOGS'); // Redirect to dispatch logs view for real-time tracking
    
    // Add real-time operator action log
    addSystemLog(`ALERT: Emergency Dispatch deployed. Unit ${data.unitId} routed for Incident ID #${newId} (${data.type})`);
  };

  const handleSwapUnit = (incidentId: string, newUnitId: string) => {
    const incident = incidents.find(i => i.id === incidentId);
    if (!incident) return;

    const oldUnitId = incident.unitId;

    // Direct roster mutative hot swaps
    setFleetUnits((prev) => 
      prev.map(unit => {
        // Old vehicle is set state back to Available at the location is was
        if (unit.id === oldUnitId) {
          return { ...unit, status: 'AVAILABLE', lastUpdatedMinutesAgo: 1 };
        }
        // New vehicle is instantly routed and set to Dispatched status
        if (unit.id === newUnitId) {
          return { 
            ...unit, 
            status: 'DISPATCHED', 
            location: incident.location, 
            coordinates: incident.coordinates,
            dailyDispatches: unit.dailyDispatches + 1,
            lastUpdatedMinutesAgo: 1,
          };
        }
        return unit;
      })
    );

    setIncidents(prev => 
      prev.map(inc => 
        inc.id === incidentId 
          ? { ...inc, unitId: newUnitId, alternatives: Math.max(0, inc.alternatives - 1) } 
          : inc
      )
    );

    addSystemLog(`INTERVENTION: Re-routed dispatch. Handed incident #${incidentId} off from ${oldUnitId} to unit ${newUnitId}`);
  };

  const handleForceResolve = (incidentId: string) => {
    const incident = incidents.find(i => i.id === incidentId);
    if (!incident) return;

    // Free vehicle associated
    if (incident.unitId) {
      setFleetUnits((prev) => 
        prev.map(u => 
          u.id === incident.unitId 
            ? { ...u, status: 'AVAILABLE', lastUpdatedMinutesAgo: 1 } 
            : u
        )
      );
    }

    setIncidents(prev => 
      prev.map(inc => 
        inc.id === incidentId 
          ? { 
              ...inc, 
              status: 'RESOLVED', 
              report: 'Manual override: operator forced resolution of operational logs. Units freed for immediate redeployment.' 
            } 
          : inc
      )
    );

    addSystemLog(`RESOLVED: Operator manual override successfully updated incident ID #${incidentId} state to complete.`);
  };

  // Status updates in fleet cards manually
  const handleModifyFleetStatus = (unitId: string, newStatus: UnitStatus) => {
    setFleetUnits((prev) => 
      prev.map(u => 
        u.id === unitId 
          ? { ...u, status: newStatus, lastUpdatedMinutesAgo: 1 } 
          : u
      )
    );
    addSystemLog(`STATUS UPDATED: Vehicle fleet registry changed ID ${unitId} code to [${newStatus}]`);
  };

  const handleFleetAssignToNewIncident = (unit: FleetUnit) => {
    setPrefilledCoordinates(unit.coordinates);
    setPrefilledWard(`Near ${unit.location}`);
    setPreselectedUnitId(unit.id);
    setShowingDispatchForm(true);
  };

  const handleRadarCoordinatesDispatch = (coords: string, wardName: string) => {
    setPrefilledCoordinates(coords);
    setPrefilledWard(wardName);
    setPreselectedUnitId(null);
    setShowingDispatchForm(true);
  };

  const addSystemLog = (msg: string) => {
    const timestamp = new Date().toLocaleTimeString();
    setLogsAtmosphere(prev => [`[${timestamp}] ${msg}`, ...prev.slice(0, 8)]);
  };

  // Clear simulated storage
  const handleWipeRestoreDefaults = () => {
    if (confirm('Operational Override: Wipe active logs and restore base metropolitan default configurations?')) {
      localStorage.removeItem('resq_fleet_units');
      localStorage.removeItem('resq_incidents');
      localStorage.removeItem('resq_active_tab');
      setFleetUnits(INITIAL_FLEET_UNITS);
      setIncidents(INITIAL_INCIDENTS);
      setActiveTab('MAP');
      setShowingDispatchForm(false);
      addSystemLog('SYSTEM DECK: Hard default configurations safely restored.');
    }
  };

  // --- Atmosphere Simulation Trigger (Operator simulator board) ---
  const handleInjectSimulatedEmergency = () => {
    const categories: EmergencyType[] = ['TRAUMA', 'CARDIAC', 'RESPIRATORY', 'BURNS', 'NEUROLOGICAL'];
    const randomCategory = categories[Math.floor(Math.random() * categories.length)];
    const randomWards = [
      { name: 'Ward 112 - Malleshwaram', coords: '13.0031, 77.5694' },
      { name: 'Ward 80 - Indira Nagar', coords: '12.9815, 77.6409' },
      { name: 'Ward 141 - Jayanagar', coords: '12.9348, 77.5694' },
      { name: 'Ward 151 - Koramangala', coords: '12.9348, 77.6189' },
      { name: 'Ward 162 - Shivajinagar', coords: '12.9716, 77.5946' },
    ];
    const pickedWard = randomWards[Math.floor(Math.random() * randomWards.length)];
    
    const mockCreated: Incident = {
      id: (1000 + incidents.length + 1).toString().substring(1),
      type: randomCategory,
      severity: Math.floor(Math.random() * 5) + 5, // high severity
      location: pickedWard.name,
      coordinates: pickedWard.coords,
      status: 'ACTIVE',
      etaInSeconds: 300,
      unitId: null,
      alternatives: 2,
      createdAt: new Date().toISOString(),
    };

    setSimulatingIncomingCall(mockCreated);
    addSystemLog(`INCOMING DISPATCH REQ: Simulated 911 distress trigger: Category ${randomCategory} near ${pickedWard.name}`);
  };

  const handleAcceptSimulatedEmergency = () => {
    if (!simulatingIncomingCall) return;
    setPrefilledCoordinates(simulatingIncomingCall.coordinates);
    setPrefilledWard(simulatingIncomingCall.location);
    setSelectedEmergencyType(simulatingIncomingCall.type);
    setPreselectedUnitId(null);
    setShowingDispatchForm(true);
    setSimulatingIncomingCall(null);
  };

  // State utility to override the initial state of the dispatch form trigger manually
  const [selectedEmergencyType, setSelectedEmergencyType] = useState<EmergencyType>('CARDIAC');

  return (
    <div className="min-h-screen bg-stone-950 font-sans text-on-surface flex flex-col items-center justify-center p-0 md:p-8 overflow-x-hidden selection:bg-primary selection:text-on-primary">
      {/* Outer Flex Container for Layout Alignment */}
      <div className="w-full max-w-6xl flex flex-col lg:flex-row gap-8 items-stretch justify-center">
        
        {/* SIDE PANEL CONTROLLER BOARD (Visible only on medium/large desktop viewports to aid live demonstrations) */}
        <aside className="hidden lg:flex flex-col gap-5 w-[330px] p-6 bg-[#161717]/90 rounded-2xl border border-outline-variant/30 select-none text-left">
          <div className="flex items-center gap-2 pb-2 border-b border-outline-variant/40">
            <span className="material-symbols-outlined text-primary text-[28px]">health_and_safety</span>
            <div>
              <h2 className="text-sm font-extrabold uppercase text-white tracking-wider">RESQ DISPATCH DECK</h2>
              <p className="text-[10px] text-primary tracking-widest font-mono">OPERATOR FRONTEND SIM</p>
            </div>
          </div>

          <div className="bg-surface p-3.5 border border-outline-variant/45 rounded-xl">
            <h3 className="text-xs font-bold text-zinc-200 uppercase mb-1 font-mono tracking-tight text-primary">Simulate Emergency Events</h3>
            <p className="text-[11px] text-zinc-400 leading-normal mb-3">
              Trigger a realistic simulated distress call onto the operator console coordinates to test dispatch flows.
            </p>
            <button
              id="operator-simulate-call-trigger"
              className="w-full bg-[#E53935] hover:bg-[#E53935]/90 text-white font-mono font-bold uppercase py-2 px-3 text-[11px] rounded-DEFAULT transition-transform active:scale-95 duration-100 flex items-center justify-center gap-1.5 shadow-[0_4px_12px_rgba(229,57,53,0.3)] cursor-pointer"
              onClick={handleInjectSimulatedEmergency}
            >
              <span className="material-symbols-outlined text-[15px] animate-pulse">ring_volume</span>
              <span>TRIGGER INCIDENT CALL</span>
            </button>
          </div>

          {/* Incoming Call Locked alert drawer */}
          {simulatingIncomingCall && (
            <div className="bg-red-950/40 border border-primary p-3.5 rounded-xl animate-pulse">
              <span className="text-[9px] font-mono text-primary tracking-wider uppercase font-bold block">🚨 INCOMING 911 MUTATIVE REQ</span>
              <p className="text-xs font-bold text-white mt-1.5 uppercase tracking-wide">
                {simulatingIncomingCall.type} CASE REPORTED
              </p>
              <p className="text-[11px] text-zinc-300 mt-1">
                Pinpoint: {simulatingIncomingCall.location}
              </p>
              <div className="flex gap-2 mt-3">
                <button
                  className="flex-1 bg-red-800 hover:bg-primary-container text-white py-1 px-2 font-mono text-[10px] font-bold uppercase rounded-sm cursor-pointer"
                  onClick={handleAcceptSimulatedEmergency}
                >
                  DISPATCH
                </button>
                <button 
                  className="bg-transparent border border-outline-variant hover:text-white py-1 px-2 font-mono text-[10px] rounded-sm text-zinc-400 cursor-pointer"
                  onClick={() => setSimulatingIncomingCall(null)}
                >
                  IGNORE
                </button>
              </div>
            </div>
          )}

          {/* Quick HUD Telemetry metrics log */}
          <div className="flex-1 flex flex-col bg-surface p-3.5 border border-outline-variant/30 rounded-xl relative overflow-hidden">
            <span className="text-[9px] font-mono uppercase text-zinc-500 font-bold block mb-2">OPERATOR ACTIVITY LOGGER</span>
            <div className="flex-1 overflow-y-auto scrollbar-hide text-[10px] font-mono space-y-2 text-zinc-400 h-[170px] pr-1 select-text">
              {logsAtmosphere.length > 0 ? (
                logsAtmosphere.map((log, index) => (
                  <div key={index} className="border-b border-zinc-900 pb-1.5">
                    <span className="text-zinc-500 block leading-tight">{log.split(' ')[0]}</span>
                    <span className="text-zinc-300 block font-sans font-semibold leading-normal break-words mt-0.5">{log.replace(/^\[.*?\]\s/, '')}</span>
                  </div>
                ))
              ) : (
                <div className="text-zinc-600 italic text-center pt-8">
                  No active logs on this terminal. Dispatch an emergency or tap coordinates on map to begin logging.
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-between items-center bg-surface-container/20 p-2 border border-outline-variant/20 rounded-xl">
            <span className="text-[10px] text-zinc-500 font-mono font-medium">Metro Database</span>
            <button
              id="wipe-defaults-deck-btn"
              className="text-[10px] text-primary hover:text-white font-mono font-bold uppercase cursor-pointer"
              onClick={handleWipeRestoreDefaults}
            >
              Reset Defaults
            </button>
          </div>
        </aside>

        {/* PHYSICAL SMARTPHONE CHASSIS FRAME */}
        <section 
          id="resq-mobile-chassis-frame"
          className="w-full md:w-[410px] md:h-[844px] bg-stone-950 md:rounded-[48px] md:border-8 md:border-neutral-800 md:shadow-[0_25px_60px_-15px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden relative mx-auto transition-transform flex-shrink-0"
        >
          {/* Bezel Camera slot Punch hole notch (Simulation only visible on desktop viewports) */}
          <div className="hidden md:absolute md:top-2 md:left-1/2 md:-translate-x-1/2 md:w-28 md:h-6 md:bg-neutral-800 md:rounded-full md:z-50 md:flex md:items-center md:justify-center">
            <div className="w-3.5 h-3.5 bg-neutral-900 rounded-full mr-2 border border-neutral-700/40"></div>
            <div className="w-1.5 h-1.5 bg-sky-900/40 rounded-full"></div>
          </div>

          {/* Physical Phone Side Buttons decoration */}
          <div className="hidden md:block absolute top-[120px] -right-[10px] w-[3px] h-[40px] bg-neutral-700 rounded-l-sm"></div>
          <div className="hidden md:block absolute top-[180px] -right-[10px] w-[3px] h-[55px] bg-neutral-700 rounded-l-sm"></div>
          <div className="hidden md:block absolute top-[140px] -left-[10px] w-[3px] h-[55px] bg-neutral-700 rounded-r-sm"></div>

          {/* APPLICATION MAIN SCROLL FRAME */}
          <div className="flex-1 flex flex-col h-full bg-surface select-none pt-2 md:pt-4">
            
            {/* TopAppBar Navigation matches user mock images */}
            <header className="flex justify-between items-center px-4 h-12 w-full z-40 bg-surface border-b border-outline-variant relative flex-shrink-0 md:mt-2">
              <div className="flex items-center gap-1.5">
                <span className="material-symbols-outlined text-primary text-[28px]">ambulance</span>
                <h1 className="font-sans text-xl font-extrabold text-primary uppercase tracking-tighter">
                  ResQ
                </h1>
              </div>
              <div className="flex items-center gap-1">
                <span className="font-mono text-[11px] text-on-surface-variant font-bold">
                  {realTimeStr} • 
                </span>
                <div className="flex items-center gap-1 text-primary font-bold font-mono text-[11px] pl-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse inline-block"></span>
                  LIVE
                </div>
              </div>
            </header>

            {/* MAIN SWITCHBOARD LAYOUT CONTROLLER */}
            <main id="app-main-viewports-viewport" className="flex-1 overflow-y-auto overflow-x-hidden p-4 pb-24 relative scrollbar-hide">
              {showingDispatchForm ? (
                /* INLINE DISPATCH TRIGGER EXPANSION PANEL DRAWER */
                <NewDispatchForm
                  initialCoordinates={prefilledCoordinates}
                  initialWard={prefilledWard}
                  preselectedUnitId={preselectedUnitId}
                  availableUnits={availableUnitsList}
                  onSubmit={handleDeployDispatch}
                  onCancel={() => setShowingDispatchForm(false)}
                />
              ) : (
                /* SWITCH TAB ENGINE VISUAL CONTENT */
                <>
                  {activeTab === 'MAP' && (
                    <div className="flex flex-col gap-4 animate-fade-in">
                      {/* Live operational Radar Map */}
                      <MapView
                        fleetUnits={fleetUnits}
                        activeIncidents={incidents}
                        onNewIncidentClick={handleRadarCoordinatesDispatch}
                        onSelectUnit={(unit) => {
                          setPrefilledCoordinates(unit.coordinates);
                          setPrefilledWard(`Near ${unit.location}`);
                          setPreselectedUnitId(unit.id);
                          setShowingDispatchForm(true);
                        }}
                      />

                      {/* Map Bottom Interactive drawer stats panel matching image 2 mockup overlay */}
                      <section className="bg-surface-container p-4 border border-outline-variant rounded-DEFAULT shadow-xl animate-fade-in relative z-10 -mt-10 mx-1 select-none">
                        <div className="grid grid-cols-3 gap-1.5">
                          <div className="flex flex-col border-l-4 border-primary pl-2.5">
                            <span className="font-mono text-2xl leading-none font-bold text-primary">
                              {counts.active.toString().padStart(2, '0')}
                            </span>
                            <span className="font-sans text-on-surface-variant text-[9px] uppercase leading-tight mt-1 font-bold tracking-wide">
                              Active Incidents
                            </span>
                          </div>
                          <div className="flex flex-col border-l-4 border-tertiary pl-2.5">
                            <span className="font-mono text-2xl leading-none font-bold text-tertiary">
                              {counts.available.toString().padStart(2, '0')}
                            </span>
                            <span className="font-sans text-on-surface-variant text-[9px] uppercase leading-tight mt-1 font-bold tracking-wide">
                              Available Units
                            </span>
                          </div>
                          <div className="flex flex-col border-l-4 border-secondary-container pl-2.5">
                            <span className="font-mono text-2xl leading-none font-bold text-secondary-container">
                              {counts.dispatched.toString().padStart(2, '0')}
                            </span>
                            <span className="font-sans text-on-surface-variant text-[9px] uppercase leading-tight mt-1 font-bold tracking-wide">
                              Dispatched Roster
                            </span>
                          </div>
                        </div>
                      </section>
                    </div>
                  )}

                  {activeTab === 'INCIDENTS' && (
                    <div className="animate-fade-in flex flex-col gap-3">
                      {/* Incidents feed tab lists available emergencies */}
                      <div className="flex justify-between items-center border-l-4 border-primary-container pl-3 py-1 mb-2">
                        <h2 className="font-sans text-md font-extrabold uppercase tracking-widest text-on-surface">Emergency Dashboard</h2>
                        <span className="font-mono text-[10px] bg-red-950 text-primary-container font-extrabold py-0.5 px-2 tracking-wide border border-primary-container/20 rounded-sm">
                          {counts.active} ACTIVE CHANNELS
                        </span>
                      </div>

                      <LogsView
                        incidents={incidents}
                        availableUnits={availableUnitsList}
                        onSwapUnit={handleSwapUnit}
                        onResolveIncident={handleForceResolve}
                      />
                    </div>
                  )}

                  {activeTab === 'FLEET' && (
                    <div className="animate-fade-in">
                      <FleetView
                        fleetUnits={fleetUnits}
                        onAssignToNewIncident={handleFleetAssignToNewIncident}
                        onModifyStatus={handleModifyFleetStatus}
                      />
                    </div>
                  )}

                  {activeTab === 'LOGS' && (
                    <div className="animate-fade-in">
                      <LogsView
                        incidents={incidents}
                        availableUnits={availableUnitsList}
                        onSwapUnit={handleSwapUnit}
                        onResolveIncident={handleForceResolve}
                      />
                    </div>
                  )}
                </>
              )}
            </main>

            {/* FLOATING ACTION EMERGENCY INJECT BUTTON (FAB Map overlay) */}
            {activeTab === 'MAP' && !showingDispatchForm && (
              <button
                id="floating-new-incident-fab"
                className="fixed bottom-[140px] right-4 md:absolute md:bottom-28 md:right-5 z-40 bg-[#E53935] text-white flex items-center justify-center gap-1.5 px-5 py-3 rounded-DEFAULT shadow-[0_4px_16px_rgba(229,57,53,0.55)] active:scale-95 duration-100 transition-all hover:brightness-110 cursor-pointer text-center"
                onClick={() => {
                  setPrefilledCoordinates('12.9716, 77.5946');
                  setPrefilledWard('Ward 162 - Shivajinagar');
                  setPreselectedUnitId(null);
                  setShowingDispatchForm(true);
                }}
              >
                <span className="material-symbols-outlined text-[18px]">emergency</span>
                <span className="font-mono text-xs font-extrabold uppercase tracking-wider text-[11px]">
                  New Incident
                </span>
              </button>
            )}

            {/* BottomNavBar Tab controls matches mockup pictures perfectly */}
            <nav className="fixed bottom-0 left-0 w-full md:absolute md:bottom-0 z-40 flex justify-around items-center h-16 bg-surface-container-lowest border-t border-outline-variant flex-shrink-0">
              
              {/* Map view tab item */}
              <button
                id="nav-tab-map"
                className={`flex flex-col items-center justify-center w-20 py-1 transition-all cursor-pointer rounded-DEFAULT ${
                  activeTab === 'MAP' && !showingDispatchForm
                    ? 'bg-secondary-container text-on-secondary-container shadow-[0_0_10px_rgba(255,117,27,0.35)]'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
                onClick={() => {
                  setShowingDispatchForm(false);
                  setActiveTab('MAP');
                }}
              >
                <span 
                  className="material-symbols-outlined text-[20px]"
                  style={{ fontVariationSettings: activeTab === 'MAP' && !showingDispatchForm ? "'FILL' 1" : "'FILL' 0" }}
                >
                  map
                </span>
                <span className="font-mono text-[9px] font-bold uppercase mt-0.5 tracking-wider select-none">
                  Map
                </span>
              </button>

              {/* Incidents dashboard tab item */}
              <button
                id="nav-tab-incidents"
                className={`flex flex-col items-center justify-center w-20 py-1 transition-all cursor-pointer rounded-DEFAULT ${
                  activeTab === 'INCIDENTS' && !showingDispatchForm
                    ? 'bg-secondary-container text-on-secondary-container shadow-[0_0_10px_rgba(255,117,27,0.35)]'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
                onClick={() => {
                  setShowingDispatchForm(false);
                  setActiveTab('INCIDENTS');
                }}
              >
                <div className="relative">
                  <span 
                    className="material-symbols-outlined text-[20px]"
                    style={{ fontVariationSettings: activeTab === 'INCIDENTS' && !showingDispatchForm ? "'FILL' 1" : "'FILL' 0" }}
                  >
                    emergency_share
                  </span>
                  {counts.active > 0 && (
                    <span className="absolute -top-1.5 -right-2 bg-primary-container text-white text-[7.5px] font-mono font-extrabold w-3.5 h-3.5 rounded-full flex items-center justify-center border border-surface leading-none">
                      {counts.active}
                    </span>
                  )}
                </div>
                <span className="font-mono text-[9px] font-bold uppercase mt-0.5 tracking-wider select-none">
                  Incidents
                </span>
              </button>

              {/* Fleet status ledger tab item */}
              <button
                id="nav-tab-fleet"
                className={`flex flex-col items-center justify-center w-20 py-1 transition-all cursor-pointer rounded-DEFAULT ${
                  activeTab === 'FLEET' && !showingDispatchForm
                    ? 'bg-secondary-container text-on-secondary-container shadow-[0_0_10px_rgba(255,117,27,0.35)]'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
                onClick={() => {
                  setShowingDispatchForm(false);
                  setActiveTab('FLEET');
                }}
              >
                <span 
                  className="material-symbols-outlined text-[20px]"
                  style={{ fontVariationSettings: activeTab === 'FLEET' && !showingDispatchForm ? "'FILL' 1" : "'FILL' 0" }}
                >
                  ambulance
                </span>
                <span className="font-mono text-[9px] font-bold uppercase mt-0.5 tracking-wider select-none">
                  Fleet
                </span>
              </button>

              {/* Operations logs feed tab item */}
              <button
                id="nav-tab-logs"
                className={`flex flex-col items-center justify-center w-20 py-1 transition-all cursor-pointer rounded-DEFAULT ${
                  activeTab === 'LOGS' && !showingDispatchForm
                    ? 'bg-secondary-container text-on-secondary-container shadow-[0_0_10px_rgba(255,117,27,0.35)]'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
                onClick={() => {
                  setShowingDispatchForm(false);
                  setActiveTab('LOGS');
                }}
              >
                <span 
                  className="material-symbols-outlined text-[20px]"
                  style={{ fontVariationSettings: activeTab === 'LOGS' && !showingDispatchForm ? "'FILL' 1" : "'FILL' 0" }}
                >
                  history
                </span>
                <span className="font-mono text-[9px] font-bold uppercase mt-0.5 tracking-wider select-none">
                  Logs
                </span>
              </button>
            </nav>
          </div>
        </section>

        {/* SIDE BAR TRACE & RESOURCE TIPS (Shows on extra-large desktop viewports to document developer integration) */}
        <aside className="hidden xl:flex flex-col gap-4 w-[335px] p-6 bg-[#161717]/80 rounded-2xl border border-outline-variant/30 select-none text-left">
          <span className="text-[10px] font-mono text-zinc-500 font-extrabold tracking-widest uppercase">DEVELOPMENT GUIDE</span>
          <h2 className="text-sm font-bold text-white uppercase tracking-tight -mt-1.5">ResQ operator Console</h2>
          
          <div className="bg-surface-container/60 p-4 border border-outline-variant/30 rounded-xl space-y-3">
            <div>
              <span className="text-[9px] font-mono text-primary uppercase font-bold tracking-wide">Metropolitan Map Sensor</span>
              <p className="text-[11px] text-zinc-400 leading-normal mt-0.5">
                Click **any location** directly inside the live tactical vector map grid. The operator console locks the coordinates and presents prefilled emergency routing layouts!
              </p>
            </div>
            <div>
              <span className="text-[9px] font-mono text-primary uppercase font-bold tracking-wide">Fleet Orchestrations</span>
              <p className="text-[11px] text-zinc-400 leading-normal mt-0.5">
                Inspect the **Fleet tab**. Filter units by available statuses and expand logs. Available units present click-to-dispatch prefilled emergency routing commands.
              </p>
            </div>
            <div>
              <span className="text-[9px] font-mono text-primary uppercase font-bold tracking-wide">Real-time ETAs</span>
              <p className="text-[11px] text-zinc-400 leading-normal mt-0.5">
                Active incident timers decrement live second-by-second in logs. When vehicles reach scenes, the system triggers resolution actions, automatically clearing logs and releasing responders.
              </p>
            </div>
          </div>

          <div className="flex-1 flex flex-col bg-surface p-4 border border-outline-variant/35 rounded-xl justify-center items-center text-center">
            <span className="material-symbols-outlined text-primary-container text-[36px] mb-2 animate-bounce">devices</span>
            <p className="text-xs font-bold text-zinc-300">FULLY MOBILE RESPONSIVE</p>
            <p className="text-[11px] text-zinc-500 mt-1 leading-normal">
              Designed as a premium, native-feeling mobile application. Resize the preview layout viewport to view full widescreen.
            </p>
          </div>

          <div className="p-3 border border-zinc-900 bg-surface-container-low text-[10px] text-zinc-500 font-mono text-center tracking-tight rounded-xl">
            Coded with Antigravity AI build deck.
          </div>
        </aside>

      </div>
    </div>
  );
}
