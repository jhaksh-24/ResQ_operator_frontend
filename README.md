# ResQ: Intelligent Spatial Dispatch & Dynamic Mesh Engine
### Real-Time Emergency Ambulance Telemetry, Spatial PostGIS Voronoi Tiling, and Deep KDE Risk Modeling

ResQ is a high-performance full-stack spatio-temporal emergency response engine designed for the urban landscape of Bengaluru. By combining real-time Web-GIS interfaces, spatial PostGIS boundary calculations, dynamic Voronoi polygon cell generation, and Redis-hot-state fleet telemetry, ResQ minimizes emergency dispatch latencies and optimizes rescue routing.

---

## 🏗️ System Architecture

The ResQ platform employs a highly robust double-layer architecture:
*   **Web Client (Frontend)**: Real-time interactive dashboard built on **React 18 (Vite)**, matching **Tailwind CSS** guidelines with robust **Leaflet** maps. It visualizes physical station seed nodes, real-time KNN connectivity links, and live-updated irregular Risk Mesh slices.
*   **Spatio-Temporal Operator Backend (Local Node `http://127.0.0.1:8000`)**: Powered by **PostgreSQL + PostGIS** for high-performance spatial partitioning, and **Redis** for sub-millisecond hot-access fleet status caching.

```
       +-------------------------------------------------------+
       |                  React Leaflet Web UI                 |
       +---------------------------+---------------------------+
                                   |
                HTTP REST API calls / Native JSON / GeoJSON
                                   |
                                   v
       +-------------------------------------------------------+
       |             Spatio-Temporal Python Backend            |
       |                   (http://127.0.0.1:8000)             |
       +-------------+---------------------------+-------------+
                     |                           |
                     v                           v
       +-----------------------------+   +---------------------+
       |      PostgreSQL / PostGIS   |   |   Redis Hot-Cache   |
       |  (Voronoi Polygons, KDE)    |   |  (Fleet Telemetry)  |
       +-----------------------------+   +---------------------+
```

---

## 📡 Live Backend Endpoint Directory

Here is the explicit catalog of every active endpoint powered by the ResQ spatial engine, group-structured by operational scope.

### 1. 🗺️ Spatial Mesh & Boundary Engine (PostGIS & KDE)
These endpoints drive the gapless tiling layers and physical seed stations shown in the interactive Leaflet map interface:

*   **`GET` `/zones/mesh`**
    *   **Role**: Serves the complete PostGIS-calculated Voronoi zone partition covering Bengaluru as a unified contiguous sheet (no gaps or duplicate boundaries).
    *   **Response Format**: standard GeoJSON `FeatureCollection` with Polygon or MultiPolygon geometries containing property fields like `risk_score` and `risk_level`.
*   **`GET` `/api/dispatch-centers`**
    *   **Role**: Retrieves registered active physical emergency stations/hubs. Also includes physical coordinates, active fleet volume directly queried from Redis cache, and hazard index tags.
*   **`GET` `/api/mesh`**
    *   **Role**: Computes the network graph representing spatial K-Nearest Neighbors (KNN) adjacency links between neighboring stations for structural telemetry.
*   **`GET` `/api/risk-zones`**
    *   **Role**: Backup endpoint that returns coordinate boundary loops representing irregular risk cells.
*   **`GET` `/zones/stations`**
    *   **Role**: Serves coordinate-only collections of the dispatch stations acting as Voronoi generator seeds.
*   **`GET` `/zones/risk-surface`**
    *   **Role**: Yields a high-density, high-resolution coordinate grid laying out the Gaussian Kernel Density Estimation (KDE) statistical risk heatmap.
*   **`POST` `/zones/generate`**
    *   **Role**: Forces PostGIS to re-evaluate geographic hazard occurrences, rebuilding the mesh polygons and writing them back to persistent layers.

### 2. 🚨 Fleet Telemetry (Redis Hot-State)
Manages the sub-second status of active responder teams:

*   **`GET` `/fleet/status`**
    *   **Role**: Fetches the global overview of the entire vehicle fleet (active dispatch counts, current tasks, and availability rates).
*   **`POST` `/fleet/{unit_id}/location`**
    *   **Role**: Receives live GPS coordinate streams (`lat`/`lng`) transmitted by vehicle telematics systems. Writes directly into Redis coordinates.
*   **`POST` `/fleet/{unit_id}/status`**
    *   **Role**: Modifies a responder unit's telemetry state (e.g., `available`, `en_route_hospital`, `on_scene`, `offline`).

### 3. 🏥 Emergency Dispatch & Incident Routing
Coordinates critical path response during active incidents:

*   **`POST` `/incidents/report`**
    *   **Role**: Submits a newly reported hazard incident with dynamic geolocation coordinates, confidence margins, and severity labels.
*   **`POST` `/dispatch/request`**
    *   **Role**: Runs the core routing heuristic to query nearest emergency stations, compute real-world time-to-arrival metrics, and assign optimal vehicles.
*   **`GET` `/dispatch/history`**
    *   **Role**: Audits previous response sequences and lists the specific routing decisions.
*   **`GET` `/hospital/list`**
    *   **Role**: Retrieves lists of registered clinical trauma response facilities alongside key specializations and immediate beds capacity.
*   **`GET` `/hospital/recommend`**
    *   **Role**: Evaluates severity and location to rank emergency and critical care hospital recommendations.

### 4. 🩺 Diagnostics
*   **`GET` `/`**
    *   **Role**: System gateway, offering current microservice release data, spatial settings parameters, and operational status indicators.
*   **`GET` `/health`**
    *   **Role**: Assesses real-time system connection states to PostgreSQL/PostGIS databases and Redis servers.

---

## 🔗 How the Frontend Integrates

### 1. Unified Environment Configuration
The frontend targets your local backend via the `BACKEND_API_URL` environment variable:
```env
# /.env.example
BACKEND_API_URL=http://127.0.0.1:8000
```

### 2. Contiguous Polygon Rendering Flow
In `/src/utils/geoUtils.ts`, the frontend executes the following query pipeline:
1.  **Poll `/zones/mesh`**: The frontend issues a network call to fetch the real PostGIS Voronoi mesh layer.
2.  **Robust Coordinate Unpacking**: To keep spatial rendering bulletproof, the client processes latitude, longitude, and GeoJSON coordinate formats using our custom `parseCoordinatePoint()` parser. This handles array values `[lng, lat]` vs. `[lat, lng]` seamlessly and aligns them directly to Bengaluru's geographical boundaries.
3.  **Leaflet Render**: Polygons parsed from the GeoJSON features are cleanly drawn using Leaflet `L.polygon()` with color-coding mapped according to the backend's custom hazard metric fields (`HIGH`, `MEDIUM`, or `LOW`).

### 3. Self-Healing Simulation Fallback
Should the client find the local backend unreachable (e.g. during standalone demo mode), it seamlessly switches internally to generate a deterministic, perturbed mesh covering Bengaluru. Internal vertices are mathematically warped to eliminate visual straight-line grids, producing a high-fidelity visual sheet simulation with absolutely zero rendering gaps.
