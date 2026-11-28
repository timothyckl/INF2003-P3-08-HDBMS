# HDBMS User Manual

HDBMS helps you explore **recorded HDB resale transactions**. Its prices are
past sale prices, not asking prices for homes currently on the market. It can
compare up to four sales, show mapped blocks and nearby amenities, summarize
price trends, and compare recorded prices at different straight-line
distances from one school, MRT station, or hawker centre. A signed-in
administrator can also create, read, update, and delete the source records.
The React interface uses a Flask API backed by PostgreSQL and MongoDB.

For the shortest path to a running app, follow the
[README Quick Start](../README.md#quick-start). This manual explains setup
details and how to use each page after the app starts.

Find the task you need:

- [Explore Past Sales](#explore-past-sales): Find and inspect a sale.
- [Use the Map](#use-the-map): See blocks and nearby places.
- [Compare Sales](#compare-sales): View up to four sales side by side.
- [Review Trends](#review-trends) and
  [Review Amenity Insights](#review-amenity-insights): Examine historical patterns.
- [Manage Source Records](#manage-source-records): Use administrator tools.

## Start on a Local Computer

The repository's resale CSV and the project database include the restored
2022 transactions. See the [correction record](2022_transaction_correction.md).
The `setup` and `import` steps below load a fresh, empty database. An existing
database skips an unchanged, completed import. Running `setup` again on an
existing database is safe: it adds any missing tables and views without
changing records.

Install Python 3.11 or newer, Node.js 22.12 or newer (an even-numbered release
such as 22 or 24), and Docker Compose. Open a terminal in the repository
directory. On Windows PowerShell:

```powershell
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
python --version
python -m pip install -e .
```

The version command must show Python 3.11 or newer. If the Windows `py -3`
launcher selects an older version, install Python 3.11 or newer first. If
`py` is unavailable, use a compatible `python` command.
Install the frontend dependencies once from the repository directory with
`npm --prefix frontend ci`. Repeat this only when its dependencies change.

If `.env` does not already exist, copy `.env.example` to `.env` before starting
Docker. Keep an existing `.env` rather than replacing its settings. On Windows,
run `Copy-Item .env.example .env` to make the first copy.
Set a private `ADMIN_PASSWORD` in `.env` before you use Administration.
The supplied coordinates need no OneMap account or API key.

```powershell
docker compose up -d --wait
python -m hdbms.cli setup
python -m hdbms.cli import
python -m hdbms.cli restore-coordinates
python -m hdbms.cli audit
```

On macOS or Linux, activate the environment with
`source .venv/bin/activate` and copy `.env.example` to `.env` with your usual
file command if needed. Run the remaining commands in the same order. Existing Docker
volumes retain imported records; the import command skips completed snapshots.
The audit reads the five source datasets and databases without changing them.

There is no default administrator password. `ADMIN_USERNAME` defaults to `admin`.
`DB_PASSWORD` has the local Docker default shown in `.env.example`. Keep `.env`
private. The bundled `datasets/prepared_coordinates.json` restores mapped and
unresolved HDB block and school locations without a OneMap account. It is
checked against the supplied relational datasets and will not overwrite a
different existing point. To refresh coordinates for changed source data,
configure `ONEMAP_API_KEY` and run `python -m hdbms.cli geocode` separately.

After the one-time installation above, start the website from the repository
directory with one PowerShell command:

```powershell
.\start.cmd
```

This starts the Docker databases, Flask API, and React development server in
one terminal and opens the website in your default browser. It uses the
project's `.venv` Python automatically. Press Ctrl+C
to stop Flask and React; Docker keeps the imported data and can stay running.
If the website is already running, stop that terminal first so ports 5000 and
5173 are free.
On macOS or Linux, run `docker compose up -d --wait` and then
`npm --prefix frontend start` from the repository directory. The frontend
launcher starts Flask and React together.

If you prefer separate terminals for debugging, start Flask with
`flask --app hdbms.api:create_app run --host 127.0.0.1 --port 5000` and React
with the following commands:

```powershell
cd frontend
npm run dev
```

Open `http://127.0.0.1:5173`. The React
development server forwards `/api` requests to Flask.

For a first visit, open **Explore** and make sure that past sales appear.
Choose a sale address to open its details, then use **Back to results** to
return to the same search. Open **Map** in Explore to see the mapped blocks
and amenities. Open **Trends** or **Insights** from the sidebar to review
historical patterns. These pages do not need an administrator sign-in.

The sidebar on the left opens Explore, Compare, Trends, Insights and, at the
bottom, the administrator sign-in. The panel button at the top hides or shows
the sidebar; on a phone, the menu button at the top right opens it. The moon or
sun button beside **Admin log in** switches between the light and dark themes,
and the browser remembers the choice. Without a saved choice the app follows the
device's light or dark setting.

## Explore Past Sales

Explore opens with the most recent recorded sales. The filter row under the
search box holds **Town**, **Flat type**, the sale period and the price. The
sale period button opens the from and to months and the quick choices
**Last 12 months**, **Since 2020** and **All**. The price button opens a small
chart of how many matching sales fall in each price band; the bands inside your
price range are darker. Drag the two handles under the chart to set the price
range in S$10,000 steps, or type exact prices in the boxes; a handle at either
end means no limit on that side. **More filters** opens a panel with street,
flat model, floor area, storey, remaining lease, completion year, and
residential status; it opens by itself when one of those filters is in use.
Once a town is chosen, **Street** lists only that town's streets.
**Apply filters** appears once you change a filter and updates the results;
**Clear all** appears while filters are in use and starts over. On a phone,
**Filters** opens the filters in a sheet from the bottom of the screen and
gives the number of filters in use.
Type a month as `2021-06`, `06-21`, `06-2021`, `Jun-21`, `Jun 2021` or
`June 2021`, in any letter case, with a dash, spaces or no separator. A
two-digit year means 20YY.
The search address includes the filters and page, so reloading or sharing that
address restores the same search. **Show** sets how many sales each page lists:
20, 50, 80, 120 or 150. Use the page controls to browse them: **Previous** and
**Next** step one page, and the numbered buttons open
the first page, the last page or a page near the current one. **Sort** orders
the results by newest, oldest, highest or lowest price, or by **Best match**;
without a choice, the closest matches to a search come first. On a wider screen, the grid and table
buttons beside **Sort** switch between cards and a compact table. A card shows the recorded
sale month, address, town, price, price per square metre, flat type, floor
area, remaining lease, flat model and storey range. **Not recorded** means the
source data lacks that field; it is different from a recorded zero.

Choose a sale's address for its property, block, nearby amenities,
and other recorded sales at the same block. The top bar shows the sale's
address after **Explore**. The sale page lists the block's uses as Yes or No
and its dwelling units by flat type and tenure. **Nearest places** names the
closest MRT exit, school and hawker centre. A chart plots every recorded sale at
the block, with this sale labelled, and the table under it lists those sales
five at a time. **Nearby amenities** has a radius list from 100 m to 5 km and a
small map of the block, the radius and each nearby place; **Open in map** opens
the block on the Explore map. **Amenity accessibility** shows cumulative counts
of distinct MRT stations and hawker centres within fixed distances of 500 m,
1 km, and 2 km. These counts do not change when you change the Nearby radius.
Schools appear in the Nearby list, not in this fixed-count table. A zero means
that no place was found; **Unavailable** means that the block lacks coordinates
or the amenity data could not be queried. **Back to results** returns to the filtered
Explore search and its previous position; on a phone it sits in the top bar. A
direct detail link falls back to Explore. To share a sale, copy the address
from the browser.

## Sort by Best Match

Choose **Sort: Best match** in Explore to put the sales at the best-matching
blocks first, each block's cheapest sale first. **Top matching blocks** above
the sales shows the five best blocks with their median price per square
metre, median lease left, nearest MRT exit, school and hawker centre, and a bar
for each part of the score; **View this block's sales** lists only that block's
sales, lowest price first. It compares the HDB blocks in your filtered results that have a
confirmed location and at least three matching sales. The option is greyed out
until your filters leave at most 2,000 such blocks; add a town, flat type,
date or price filter to use it. If your filters become too broad while it is
chosen, Explore lists the newest sales first and says so.

**Priorities** beside **Sort** chooses what matters most: **Balanced**,
**Lower prices**, **MRT access** or **Schools and food**. Each card shows its
block's score, such as **82.4 · relative match**; point at it to see the five
parts: historical price per square metre, remaining lease, and straight-line
distance to the nearest MRT exit, school and hawker centre. A part without data
drops out of the score. **No score** marks a block that has too few matching
sales or no confirmed location. The score is relative to the other matching
blocks, so it is not a price prediction or a measure of neighbourhood quality.

## Search Past Sales

On Explore, type in the large search box and press Enter. On every other page
except Admin, use the search box in the top bar; Explore then opens with the
matching sales. **Popular** under the Explore search box offers example
searches. A search made on Explore keeps the filters you have applied; a
search from another page starts without filters. Search again with an empty box, or choose **Clear all**, to remove the
search. Closer matches come first, then the most recent sales. The search
understands:

- **Addresses:** block number, street, and town, such as
  `406 Ang Mo Kio Ave 10`. Full road words match their abbreviations, so
  `Avenue` finds `AVE`. `Blk` and `Block` are ignored.
- **Flat types:** such as `4 room`, `4-room`, or `5rm`.
- **Numbers:** a plain number matches a block or street number, or a floor
  area within 10 percent. Exact block and street numbers come first, then the
  closest floor areas. Add a unit, such as `90 sqm` or `90 m2`, to match floor
  area only.
- **Place names:** when the words match no address, the search looks for a
  school, MRT station, or hawker centre with every word in its name. It shows
  sales at HDB blocks within 1 km of that place, nearest first. Distance to an
  MRT station is to its nearest recorded exit. Distances are straight-line,
  not walking distances. Explore names the matched place above the results.

Every word must match. A search can have up to 100 characters and eight terms;
a longer one shows an error. The map uses the same search. Trends uses the
filters but not the search term.

## Use the Map

Choose **Map** in Explore. Under **Show blocks**, **Matching past sales** shows
distinct mapped HDB blocks with sales matching the current filters and search,
across all result pages. **All HDB blocks** shows every block with a confirmed map location,
including blocks without recorded sales; sale filters do not apply in that
scope. The scope changes only when you choose it. The map opens zoomed to fit
the shown blocks and their nearby amenities. HDB, school, MRT-exit, and
hawker-centre layers start on; turn any of them off with their checkboxes in
**Map layers** beside the map (above it on a phone). School, MRT-exit, and
hawker-centre markers appear only
within the distance chosen in **Amenities within**, from 100 m to 50 km, of a
shown block. It starts at
50 km with no search or filters, and at 2 km once you search or filter. Use the
Search bar to find a particular block. Select a block marker
for its past sales and nearby amenities; a dashed circle on the map shows the
nearby radius chosen in the block panel. Select a school, MRT exit, or hawker
centre to list the nearest of each within 1 km. Clusters group nearby blocks
until you zoom in. School, MRT-exit, and hawker-centre markers appear once you
zoom in to about town level, and sit under the clusters so the counts stay
readable.

A notice lists any blocks that cannot appear on the map because their
locations could not be confirmed. A sale at an unmapped block remains in
Explore search even though
it cannot have a map marker. A block without recorded sales does not offer a
sale-detail action. Details for a selected place open in a card over the map on
a wide screen and in a sheet from the bottom of the screen on a phone; the
close button hides them. A
missing amenity collection is labelled unavailable;
an available collection with no nearby result shows zero. The streets and
place names under the markers come from an online map service. Without an
internet connection the map says **Map tiles are unavailable offline**; the
block and amenity markers still come from the local databases.

## Compare Sales

Use **Add to comparison** on Explore cards; a chosen card shows
**Added to comparison** and a blue outline. On Explore (the list and the map),
the comparison bar at the bottom of the page shows the selection in order and
lets you remove a sale or open **Compare selected**, which becomes available
once you choose at least two sales. Other pages keep the
selection without the bar; the number beside **Compare** in the sidebar shows
how many are chosen. On a phone, the bar shows only the count and **Compare**;
remove a sale from its card or from the Compare page. Select up to four distinct
sales. The selection lasts through page navigation and normal reloads in the
same browser tab. Open **Compare** for **At a glance**: price, price per square
metre, floor area, remaining lease, and the nearest MRT exit, school and hawker
centre, with a column for each sale, headed by its address, month and storeys.
The first sale is the reference: other sales show their difference from it as
an arrow and a percentage, green when it is better (a lower price or distance,
more floor area or lease) and red when it is worse.
Labels such as **Lowest**, **Largest** or **Closest** mark the best recorded
value. Under it, a card for each sale lists its sale facts, its block and
property, and the amenities nearby; **More
property details** shows the block's uses. On a phone, At a glance lists each
measure on its own card and you swipe sideways between the sale cards. An
address such as `/compare?ids=4,1,2` opens that selection in another browser.
Change the nearby radius to compare the same geographical range for
all selected blocks. MRT **exits** count individual exits; MRT **stations**
count distinct station names, with distance measured to the nearest recorded
exit. Each sale card also shows the fixed **Amenity accessibility** counts for
MRT stations and hawker centres, so you can compare access across the selected
blocks. These cumulative 500 m, 1 km, and 2 km counts stay fixed when you
change the adjustable comparison radius. Distances are geographical
straight-line distances, not walking routes.

## Review Trends

Open **Trends** to view monthly or town-level summaries. Apply the same
filters used by Explore, then select **Month** or **Town**. The chart gives a
visual summary; the figures table lists recorded sale counts, mean and median
sale prices, and mean price per square metre, starting with the latest six
months. By month, its list goes back 6 months, 1 year, 2.5 years, 5 years or
all months; by town, **Show all** lists every town. **Measure** beside **Group by**
changes what the chart plots. The summary cards show the latest median, with its
change from the month before, and the median change since the first month shown.
Months without recorded sales appear as gaps. These summaries show associations in historical data and do
not establish the cause of a price change.

## Review Amenity Insights

Open **Insights** to compare recorded prices at different straight-line
distances from one school, MRT station, or hawker centre. Start to type a place
name. Choose a suggestion from the list, or use one of the **Popular** places,
then **Show analysis**. **View on map** opens the Explore map at that place with
its details shown. You can also select an amenity marker on the Explore map and
choose **Analyse resale prices near this place**.

The result groups mapped sales into four fixed distance bands: 0 to 500 m,
500 m to 1 km, 1 to 2 km, and 2 to 5 km. Fixed bands make different places
comparable and stop a user from changing a boundary to favor one result.
**Distance groups** draws the four bands as rings around the place. Use
the filters to compare sales with similar dates and property details. Town is
a sale filter. It is not the location of the selected amenity.

The main result compares the nearest and farthest groups that contain enough
data. A group needs at least 30 sales from at least five HDB blocks. These
limits reduce the effect of a small group or one busy block. They do not prove
statistical significance. The table always shows every group and states when
more data is needed.

Use median price per m² to reduce the effect of different flat sizes. Median
is the middle value after the prices are ordered. **How to read this
analysis** explains the measures. Open **Technical details**
for map coverage and correlation. Correlation shows whether block prices tend
to rise or fall with distance. The calculation uses one median value for each
block, so blocks with many sales do not control the result. Other property and
location differences can still affect prices. The result does not prove that
distance caused a price difference.

## Manage Source Records

Open **Admin** and sign in with `ADMIN_USERNAME` and `ADMIN_PASSWORD` from
`.env`. The sign-in page shows only the logo and the theme button; the sidebar
returns after you sign in. Choose one of the five datasets from the tabs above
the records: resale transactions, HDB properties, schools, MRT exits, or hawker
centres; a phone shows them as a list. The tabs show each dataset's record count. Search or page through records, then
open one to read or edit it. Search words match the start of words in a name
or address, every word must match, and road words match their abbreviations,
so `Avenue` finds `AVE`. For resale transactions, the search also accepts a
price, such as `300,000`, `300000` or `S$300,000`, and a sale month written
as a month name and a four-digit year, such as `Jan 2017` or
`December 2021`. Other month forms, such as `2017-01`, are read as numbers.
A sale number written with `#`, such as `#214086` or `Sale #214086`, finds that
sale.
A number below 10,000 matches a block or street number rather than a price.
Resale transactions also have **Sort by** (record number, sale month or
price), with an arrow beside it that switches between ascending and
descending order, and **Filters**, which shows the Explore filters and how many
are applied. A minimum above its maximum, such as a from-month after the
to-month, shows an error. **Create record** opens an example source record.
On a narrow screen, the record list and the editor are two tabs, **Records** and
**Record editor**: opening or creating a record switches to **Record editor**,
and the close button returns to the list where you left it. A phone lists each
record with its month, price and record number.
The editor has two views, **Form** and **JSON**, that stay in step:
edit either one and the other updates as you type; **Save changes** sends the
JSON. Required fields are marked with an asterisk. **Unsaved changes** appears
after an edit, and **Discard changes** returns the
record to how it was loaded. While the JSON is not a valid JSON object, the form keeps the last valid
record and saving is blocked. The form uses the same
limits as the database: required fields, formats such as `YYYY-MM` months,
`10 TO 12` storey ranges and six-digit postal codes, positive prices and
areas with at most two decimal places, years from 1800 to 2200, whole-number
counts, and valid longitude and latitude. Text fields have no length limit.
The server checks the record again before saving; identifiers for new
records must be unique. Record IDs for editing are selected from the list,
not typed manually. To delete a record, review it and tick the explicit
confirmation box. Deletion may also remove owned child records.

MRT stations on Nearby and in place searches come from a station summary
built from the MRT exits. Creating, editing, or deleting an MRT exit rebuilds
that summary. If the exit is saved but the summary cannot be rebuilt, the
notice says so; run `python -m hdbms.cli setup` to rebuild it.

Admin writes change the connected databases. For demonstrations, browse
records in the imported project databases and perform create/update/delete
tests only against separate, disposable test databases. Choose **Sign out**
in the top bar when you finish. If your
session expires, sign in again. The API enforces administrator authorization
and CSRF checks for changes even when requests bypass the page.

## If Something Is Unavailable

- **No results:** Clear or widen filters, or use fewer search words. An
  out-of-range page can be reset to page 1.
- **Search or chart error:** Confirm Docker and Flask are running, then retry.
  MongoDB is not required for PostgreSQL transaction search or trends. While
  MongoDB is unavailable, place-name search still finds schools but not MRT
  stations or hawker centres.
- **Map or nearby data unavailable:** Check the map notices and source status.
  Unresolved block coordinates and failed amenity collections do not delete
  sale records.
- **Map tiles are unavailable offline:** The background map needs the
  internet. Reconnect and reload the page; the markers work either way.
- **Admin sign-in fails:** Check the configured username and password in the
  local `.env`; no default password is supplied.

The [README](../README.md) contains API examples and development checks. The
[data quality audit](data_quality_audit.md) records imported data and location
coverage. Do not run `docker compose down -v` against databases you want to
keep: that command removes the named data volumes.
