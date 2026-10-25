# HDBMS user manual

HDBMS helps you explore **recorded HDB resale transactions**. Its prices are
past sale prices, not asking prices for homes currently on the market. It can
compare up to four sales, show mapped blocks and nearby amenities, and summarize
price trends. The React interface uses a Flask API backed by PostgreSQL and
MongoDB. The original Streamlit interface remains available as a fallback.

## Start on a local computer

The repository's resale CSV now includes the missing 2022 transactions. The
existing imported project database still needs an approved backfill before
its results include 2022. See the
[correction record](2022_transaction_correction.md). The `setup` and `import`
steps below are for a fresh, empty database; the importer intentionally
rejects a changed snapshot in an already imported database.

Install Python 3.11 or newer, Node.js 22.12 or newer, and Docker Compose. Open a
terminal in the repository directory. On Windows PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -e .
```

If `.env` does not already exist, copy `.env.example` to `.env` before starting
Docker. Keep an existing `.env` rather than replacing its settings. On Windows,
run `Copy-Item .env.example .env` to make the first copy.

```powershell
docker compose up -d --wait
python -m hdbms.cli setup
python -m hdbms.cli import
python -m hdbms.cli audit
```

On macOS or Linux, activate the environment with
`source .venv/bin/activate` and copy `.env.example` to `.env` with your usual
file command if needed. Run the remaining commands in the same order. Existing Docker
volumes retain imported records; the import command skips completed snapshots.
The audit reads the five source datasets and databases without changing them.

Edit `.env` before using Administration. Set a private `ADMIN_PASSWORD`;
there is no default password. `ADMIN_USERNAME` defaults to `admin`.
`DB_PASSWORD` has the local Docker default shown in `.env.example`. Keep `.env`
private. If HDB and school coordinates have not been prepared, set
`ONEMAP_API_KEY` and run `python -m hdbms.cli geocode`. Coordinate preparation
can take time and uses the OneMap service. You can still search sale records
without it; unmapped locations will not appear on the map.

Start Flask in a second activated terminal:

```powershell
flask --app hdbms.api:create_app run --host 127.0.0.1 --port 5000
```

Start React in a third terminal:

```powershell
cd frontend
npm ci
npm run dev
```

Open `http://127.0.0.1:5173`. Keep Docker, Flask, and Vite running. The React
development server forwards `/api` requests to Flask. To use the original
interface, run `streamlit run src/hdbms/app.py --server.address 127.0.0.1` in
another activated terminal and open `http://127.0.0.1:8501`.

## Explore past sales

Explore opens with the most recent recorded sales. Use the visible town, flat
type, month, and price filters. **More filters** contains street, flat model,
floor area, storey, remaining lease, completion year, and residential status.
Choose **Apply filters** to update the results; **Clear all** starts over.
The search address includes the filters and page, so reloading or sharing that
address restores the same search. Use the page controls to browse 20 sales at
a time. A card shows the recorded sale month, address, price, flat type, floor
area, and price per square metre. **Not recorded** means the source data lacks
that field; it is different from a recorded zero.

Choose **View sale details** for a sale's property, block, nearby amenities,
and other recorded sales at the same block. **Back to results** returns to the
filtered Explore search and its previous position. A direct detail link falls
back to Explore.

## Use the map

Choose **Map** in Explore. **Matching past sales** shows distinct mapped HDB
blocks with sales matching the current filters, across all result pages.
**All HDB blocks** shows every block with a confirmed map location, including
blocks without recorded sales; sale filters do not apply in that scope. The
scope changes only when you choose it. Turn HDB, school, MRT-exit, and
hawker-centre layers on or off. Use the address/town search or select a marker
to inspect a place. Clusters group nearby markers until you zoom in.

The coverage message shows how many blocks and sales have confirmed map
locations. A sale at an unmapped block remains in Explore search even though
it cannot have a map marker. A block without recorded sales does not offer a
sale-detail action. A missing amenity collection is labelled unavailable;
an available collection with no nearby result shows zero.

## Compare sales

Use **Add to comparison** on Explore cards or sale details. The bar shows the
selection in order and lets you remove a sale. Select up to four distinct
sales. The selection lasts through page navigation and normal reloads in the
same browser tab. Open **Compare** to see prices, sale and property facts, and
nearby summaries side by side. On a narrow screen, swipe the comparison area
sideways. Change the nearby radius to compare the same geographical range for
all selected blocks. MRT **exits** count individual exits; MRT **stations**
count distinct station names, with distance measured to the nearest recorded
exit. Distances are geographical straight-line distances, not walking routes.

## Review trends

Open **Trends** to view monthly or town-level summaries. Apply the same search
filters used by Explore, then select **Month** or **Town**. The chart gives a
visual summary; the figures table lists recorded sale counts, mean and median
sale prices, and mean price per square metre. Months without recorded sales
appear as gaps. These summaries show associations in historical data and do
not establish the cause of a price change.

## Manage source records

Open **Admin** and sign in with `ADMIN_USERNAME` and `ADMIN_PASSWORD` from
`.env`. Choose one of the five datasets: resale transactions, HDB properties,
schools, MRT exits, or hawker centres. Search or page through records, then
open one to read or edit it. **Create record** opens an example source record.
The editor accepts JSON and validates it before saving; identifiers for new
records must be unique. Record IDs for editing are selected from the list,
not typed manually. To delete a record, review it and tick the explicit
confirmation box. Deletion may also remove owned child records.

Admin writes change the connected databases. For demonstrations, browse
records in the imported project databases and perform create/update/delete
tests only against separate, disposable test databases. If your session
expires, sign in again. The API enforces administrator authorization and CSRF
checks for changes even when requests bypass the page.

## If something is unavailable

- **No results:** Clear or widen filters. An out-of-range page can be reset to
  page 1.
- **Search or chart error:** Confirm Docker and Flask are running, then retry.
  MongoDB is not required for PostgreSQL transaction search or trends.
- **Map or nearby data unavailable:** Check the displayed coverage and source
  status. Unresolved block coordinates and failed amenity collections do not
  delete sale records.
- **Admin sign-in fails:** Check the configured username and password in the
  local `.env`; no default password is supplied.

The [README](../README.md) contains API examples and development checks. The
[data quality audit](data_quality_audit.md) records imported data and location
coverage. Do not run `docker compose down -v` against databases you want to
keep: that command removes the named data volumes.
