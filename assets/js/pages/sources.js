// Where everything comes from, what may be done with it, and what it cannot tell you.

import { el, loadIf, allStorms } from "../state.js";
import { REFS, cite } from "../refs.js";

const NCEI = "NOAA National Centers for Environmental Information";
// what it is used for, dataset, who keeps it, terms
const DATA = {
  Hurricanes: [
    ["Tracks, winds, pressures, radii", "IBTrACS v04r01", NCEI, "Public. NOAA asks for a citation."],
    ["Infrared satellite pictures, 1980 on", "GridSat-B1 climate data record", NCEI, "No constraints on access or use, as stated in every file."],
    ["Daily true-color pictures, 2000 on", "MODIS corrected reflectance, Terra and Aqua", "NASA Global Imagery Browse Services", "Open. NASA asks for the acknowledgement below."],
    ["Flood insurance claims, United States", "FIMA NFIP Redacted Claims, version 3", "Federal Emergency Management Agency", "Public under the OpenFEMA terms."]],
  Tornadoes: [
    ["Tracks, ratings, deaths, 1950 on", "Severe Weather Database, tornadoes", "NOAA Storm Prediction Center", "Public domain, U.S. Government work."],
    ["Survey texts, county pieces, damage, victims, latest years", "Storm Events Database", NCEI, "Public domain, U.S. Government work."],
    ["Track lines, damage points and photos of the surveys, mostly since 2011; points read live", "Damage Assessment Toolkit", "NOAA National Weather Service", "Public domain, U.S. Government work. The service calls it preliminary."],
    ["Radar, June 1991 on, read live", "NEXRAD Level II", "NOAA National Weather Service; archive on Amazon Web Services kept by Unidata", "Open. NOAA asks for a citation."],
    ["Ground from space, 30 m, April 2013 on, read live", "Harmonized Landsat and Sentinel-2", "NASA Global Imagery Browse Services", "Open, with the acknowledgement below."],
    ["Ground from space, 10 m pairs", "Sentinel-2 Level-2A", "European Union, Copernicus; copy on Amazon Web Services", "Free and open, with the notice \"Contains modified Copernicus Sentinel data\" and the year."],
    ["Canada, 1980 to 2009: places, ratings, some tracks, deaths, damage", "Canadian National Tornado Database, verified events", "Environment and Climate Change Canada", "Open Government Licence - Canada."],
    ["Canada, 2017 on: tracks, winds, texts; damage points, photos and aerial mosaics read live", "Northern Tornadoes Project open data", "Western University, London, Ontario", "Creative Commons Attribution-NonCommercial 4.0: with credit, not for commercial use. For that, ask ntp@uwo.ca."],
    ["Town names on local maps", "GeoNames", "geonames.org", "Creative Commons Attribution 4.0."]],
  "Thunderstorm winds": [
    ["Reports of damaging wind, 1955 on", "Severe Weather Database, wind", "NOAA Storm Prediction Center", "Public domain, U.S. Government work."],
    ["Texts, deaths, damage, 1996 on", "Storm Events Database", NCEI, "Public domain, U.S. Government work."],
    ["Radar, read live", "NEXRAD Level II", "NOAA National Weather Service; archive on Amazon Web Services kept by Unidata", "Open. NOAA asks for a citation."]],
  Floods: [
    ["Floods worldwide, 1985 to 2023: outlines, deaths, people displaced, causes", "Global Flood Records, version 0.9.0", "DFO - Flood Observatory, University of Colorado", "Public domain (CC0). The observatory asks for a citation."],
    ["United States: floods, texts, deaths, damage, 1996 on", "Storm Events Database", NCEI, "Public domain, U.S. Government work."],
    ["United States: insurance paid, depth of water, 1978 on", "FIMA NFIP Redacted Claims, version 3", "Federal Emergency Management Agency", "Public under the OpenFEMA terms."]],
  "Winter storms": [
    ["Snowstorms and their index, 1900 on", "Regional Snowfall Index", NCEI, "Public. NOAA asks for a citation."],
    ["Ice storms, texts, deaths, damage, 1996 on", "Storm Events Database", NCEI, "Public domain, U.S. Government work."]],
  Wildfires: [
    ["Outlines, 1910 on", "Interagency Fire Perimeter History; WFIGS perimeters", "National Interagency Fire Center", "Public, U.S. Government work."],
    ["Day of discovery, cause, cost of fighting, 2014 on", "WFIGS incident locations", "National Interagency Fire Center", "Public, U.S. Government work."],
    ["First day in the national report, 2004 on", "Incident Management Situation Reports", "National Interagency Coordination Center", "Public, U.S. Government work."],
    ["Texts, deaths, damage, measured gusts, 1996 on", "Storm Events Database", NCEI, "Public domain, U.S. Government work."],
    ["Smoke and burning spots, 2000 on, read live", "MODIS and VIIRS true color and active fires", "NASA Global Imagery Browse Services", "Open, with the acknowledgement below."]],
  Earthquakes: [
    ["Time, place, depth, magnitude, 1900 on", "ANSS Comprehensive Catalog (ComCat)", "U.S. Geological Survey", "Public domain, U.S. Government work."],
    ["Shaking, felt reports, people exposed, aftershocks, texts, read live", "ShakeMap, Did You Feel It, PAGER, ComCat", "U.S. Geological Survey", "Public domain, U.S. Government work."],
    ["Deaths, houses, damage", "Global Significant Earthquake Database", NCEI, "Public. NOAA asks for a citation."]],
  Tsunamis: [
    ["Events, heights on shore, arrival times, deaths, damage", "Global Historical Tsunami Database", NCEI, "Public. NOAA asks for a citation."],
    ["Depth of the sea", "ETOPO 2022", NCEI, "Public. NOAA asks for a citation."]],
  "Volcanic eruptions": [
    ["Eruptions, explosivity index, volcanoes", "Volcanoes of the World", "Smithsonian Institution, Global Volcanism Program", "Open for use with the citation below."],
    ["Deaths, their causes, damage", "Global Significant Volcanic Eruptions Database", NCEI, "Public. NOAA asks for a citation."],
    ["Sulfur dioxide, 2005 on, read live", "OMI and OMPS sulfur dioxide", "NASA Global Imagery Browse Services", "Open, with the acknowledgement below."]],
  Forecast: [
    ["Storms, severe wind, gusts, rain and snow of the next two days", "HRRR-Cast, 18 forecasts side by side, experimental", "NOAA Global Systems Laboratory; archive on Amazon Web Services", "Public domain, U.S. Government work."],
    ["Rain, snow and gusts of ten days", "AIFS ENS, 51 forecasts side by side", "European Centre for Medium-Range Weather Forecasts (ECMWF)", "Creative Commons Attribution 4.0. Changed here: corrected with past weather and mixed with the other model."],
    ["Official warnings, read live", "Active alerts", "NOAA National Weather Service", "Public domain, U.S. Government work."],
    ["What came: rain, and storms on radar", "Multi-Radar Multi-Sensor (MRMS)", "NOAA; archive on Amazon Web Services", "Public domain, U.S. Government work."],
    ["What came: snow", "National Gridded Snowfall Analysis", "NOAA National Water Center", "Public domain, U.S. Government work."],
    ["What came: gusts at airports", "Iowa Environmental Mesonet", "Iowa State University", "Public domain. The Mesonet appreciates being named."],
    ["What came: wind damage", "Storm reports of the day", "NOAA Storm Prediction Center", "Public domain, U.S. Government work."],
    ["Learning the corrections, 163 days", "High-Resolution Rapid Refresh (HRRR)", "NOAA; archive on Amazon Web Services", "Public domain, U.S. Government work."]],
  "Around an event, and the tools": [
    ["Strongest gust of each day at airports, 1997 to 2024", "Global Historical Climatology Network Daily; Integrated Surface Database", NCEI, "Public domain, U.S. Government work."],
    ["Airports minute by minute and weather balloons around an event, read live", "Iowa Environmental Mesonet", "Iowa State University; observations by NOAA and partners", "Public domain. The Mesonet appreciates being named."],
    ["The weather model at the hour of an event, 2014 on, read live", "High-Resolution Rapid Refresh (HRRR), analyses", "NOAA; archive on Amazon Web Services", "Public domain, U.S. Government work."],
    ["Buildings of today along a track, read live", "Overture Maps, buildings", "Overture Maps Foundation, with data of OpenStreetMap contributors, Microsoft, Google and others", "Open Database License."],
    ["People and homes along a track, 2010 and 2020, read live", "TIGERweb, census blocks", "U.S. Census Bureau", "Public domain, U.S. Government work."],
    ["Places by name for the address report, asked only on the press of the button", "Nominatim", "OpenStreetMap contributors", "Open Database License."],
    ["Prices of 2024", "Consumer Price Index, all urban consumers", "U.S. Bureau of Labor Statistics", "Public domain, U.S. Government work."]],
  "Several hazards": [
    ["Aerial pictures of the damage", "Emergency Response Imagery", "NOAA National Geodetic Survey", "Public domain, U.S. Government work."],
    ["Total cost and deaths, United States, 1980 to 2024", "Billion-Dollar Weather and Climate Disasters", NCEI, "Public. Retired by NOAA in 2025, so 2024 is the last year."],
    ["Government aid, 1998 on", "Disaster Declarations Summaries; FEMA Web Disaster Summaries", "Federal Emergency Management Agency", "Public under the OpenFEMA terms."],
    ["City names on world maps", "GeoNames", "geonames.org", "Creative Commons Attribution 4.0."],
    ["Coastlines and borders", "Natural Earth; U.S. Census states and counties", "naturalearthdata.com; census.gov", "Public domain."],
    ["Lettering", "Sofia Sans, Sofia Sans Extra Condensed", "The Sofia Sans Project Authors", "SIL Open Font License 1.1."]],
  "The fjord behind the pages": [
    ["Shape of the land", "Digital terrain model of Norway, from the Terrain Tiles on AWS", "Kartverket, the Norwegian Mapping Authority; tiles by Mapzen", "© Kartverket, Creative Commons Attribution 4.0."],
    ["Colors, forest and snow", "Sentinel-2, 12 July 2021", "European Union, Copernicus program", "Contains modified Copernicus Sentinel data 2021."]],
};
const LAND = [
  ["A real place", "It is the Geirangerfjord and the Sunnylvsfjord in western Norway, 62° north. The shape of the land comes from the Norwegian elevation model, with a height about every 10 meters. The colors of rock and heath, and where forest and snow are, come from a satellite picture of a cloudless July day."],
  ["Computed, not photographed", "Each view was rendered by path tracing in Blender: light is followed from the sun and the sky through leaves, off rock and over the water, as it would travel. What is finer than the data is invented: the kinds of trees and where each one stands, cracks and ledges in the rock, clouds and mist. The snow of the winter view is added, too. Houses, roads and ships are missing. The sun stands only where it can stand at this latitude."],
  ["Why it moves", "The page gets sunlight, sky light, lightning, distances and the mirror image in the water as separate pictures and adds them up on your graphics card. So clouds can throw shadows, your pointer too, waves can bend the mirror image, and a sunny day can turn into a night with thunder. If your system asks for less motion, the picture stands still."]];
const HURRICANE = [
  ["Wind speeds are 1-minute means", "Categories, rankings and colors use the U.S. best track: 1-minute mean, 10 m, open exposure. Japan, Australia, Fiji, New Zealand and La Réunion report 10-minute means, which are lower for the same storm, so their peaks are shown beside the U.S. value. For about 500 storms the U.S. record has little or no wind; those use the responsible agency's winds, with 10-minute means divided by 0.93, and their pages say so. Over the sea, a 1-minute wind times 0.93 gives a 10-minute wind and times 1.11 a 3-second gust (Harper and others 2010)."],
  ["Old records are incomplete", "Before aircraft reconnaissance and satellites, a storm was recorded if a ship or a coast met it. Counts and peak winds from those years are more likely too low than too high. To compare seasons, use 1980 onward. 44 entries of IBTrACS hold a single position and no track; they are left out."],
  ["The wind field is a model", "The moving field, the peak-wind contours and the site history come from a Holland (1980) vortex fitted to the best track, plus a background flow from the storm's motion (Lin and Chavas 2012) and a constant inflow angle of 22.6° (Zhang and Uhlhorn 2012). Where wind radii were reported, the profile is fitted to them: over 27,055 best-track points since 2004 its 34 kt radius lies within 9 km of the reported one in half of the cases. It has no terrain, roughness change or rainbands, and little asymmetry. It was tested at airports: in 458 passages of hurricanes and tropical storms since 1997 the gusts measured there were 82% of its gusts over open water, and with that share it typically misses by 5.9 kt. The methodology page has the whole test. It is not a design wind."],
  ["Landfall", "The National Hurricane Center marks landfalls in the United States for nearly every year, and in other countries only for 1951 to 1965 and since 1991. All other landfalls are computed here: the point where the track crosses a coast, with the wind interpolated between best-track points."],
  ["Losses do not compare directly", "Each figure keeps its own currency year and coverage. Total damage includes uninsured loss. Flood insurance is only what the National Flood Insurance Program paid. An empty field means no figure in these sources, not no loss."],
  ["Southern Hemisphere seasons", "They run from July to June and carry the later year, as in IBTrACS."]];
const TORNADO = [
  ["A rating is a guess at the wind from the damage", "Nobody measures the wind in most tornadoes. Surveyors look at what was hit and read the wind from the EF scale: a 3-second gust at 10 m. A tornado over open fields may be far stronger than its rating. In 120 tornadoes measured by mobile radar, ratings were 1.2 to 1.5 classes lower than the wind the radar saw (Wurman and others 2021). Damage also misses the edges and ends of a path, so widths and lengths come out too small on average (Lombardo and others 2023)."],
  ["Two American lists, joined", "The Storm Prediction Center has one line per tornado; Storm Events has one row per county, with the text. They were matched here on place, time, length, width, rating, deaths and injuries. Every join has a probability, and about 1 in 70 of those made by rule is expected to be wrong; the integrated tornado database in the repository has all of them. 1,006 tornadoes, most of them from 1993 to 1995, are only in the first list, so their pages have no text. 73 tornadoes that the first list cuts in two at a county line are put back together. From 2026 on there is only Storm Events so far. For several hundred tornadoes of 2001 and 2003 to 2006 the positions in Storm Events are wrong; the other list is used."],
  ["Times put right in January 2027", "In 1993 to 1995 the first list is exactly an hour off for 518 tornadoes outside Central time, as if the zone had been converted twice. The texts of Storm Events name the clock time for 31 of them, and 25 agree with Storm Events, none with the list. So Storm Events is used. 28 older tornadoes carry a time zone code that we had read as standard time; it is daylight time."],
  ["Old counts", "More people, phones and radar find more weak tornadoes, so totals rise without more tornadoes. EF1 and stronger is steadier. Ratings of the 1950s to 1970s were made later from newspaper reports, and 1,863 unrated tornadoes got an estimate in 2016 from their damage and length. Damage before 1996 is a class, not an amount. The width on record is a mean until 1994 and the greatest since (Agee and Childs 2014), and it rose in a step when the EF scale came in 2007 (Edwards and others 2021)."],
  ["Where the track lines come from", "For more than 10,800 tornadoes since 2007 the track is the line the surveyors drew; for 2025 that is 83% of all. The others are straight lines between the ends on record and the county lines in between. There the real path can lie several hundred meters to the side: in Joplin the worst damage was north of the line."],
  ["The wind on tornado pages is a model", "A round vortex with one of three published profiles, a constant inflow angle, and the forward speed on top. Its strongest gust is the survey estimate, or the middle of the rating when there is none. The core radius is chosen so that gusts of 65 mph fill the recorded width. Two parts are choices made here: the forward speed fades outside the core, and the strongest gust runs along the recorded track. Tested on 9,933 surveyed damage points of 168 tornadoes since 2014, it is 2 mph too high in the middle and misses a point by 21 mph on average; 58% of the points lie within 20 mph. So it has the right level. Within one tornado it hardly tells which points were hit harder (correlation 0.17), partly because a tree or a shed can only show so much wind, partly because it knows one wind for each county. In Canada it runs too high: against 3,317 points of 125 tornadoes since 2019 it is 23 km/h too high in the middle, misses a point by 36 km/h on average, and has 49% of them within 32 km/h. It was fitted to American surveys and is used in Canada unchanged. It is not a design wind."],
  ["Radar sees the storm, not the tornado", "The lowest beam passes a few hundred meters to a few kilometers above the ground and is hundreds of meters wide. Velocities are unfolded in your browser the way Py-ART does it; in nine test files, 1991 to 2026, every gate was read the same and more than 99.9% unfolded the same."],
  ["Canada has two lists and a gap", "Until 2009 it is the list of Environment and Climate Change Canada: 1,839 tornadoes, most with only a place and a rating. From 2017 on it is that of the Northern Tornadoes Project at Western University, with lengths, widths, winds and texts. The project has also gone through the older years again. It now counts 1,949 tornadoes for 1980 to 2009 and has 2010 to 2016 as well, but shows that list only to people with an account, so those years are missing here. Where it has said in public what changed, the page of the tornado says so. Tornadoes that stayed over water are left out."],
  ["More tornadoes where somebody looks", "Since 2017 Ontario has about four times and Quebec about eight times as many tornadoes of EF1 or stronger as in the older list, while the prairies have as many as before. The project searches satellite pictures for fallen trees; half of its tornadoes of EF1 or stronger came out of that search. Kunkel and others (2023) found 231 unknown ones of 1982 to 2020 the same way."],
  ["What was put right in Canada's older list", "For 80 tornadoes the local and the UTC time do not go together. Where they are minutes apart, the local time counts. For 42 one of the dates must be off by a day or two: the date that fits other tornadoes nearby is used, else the UTC one. Two path lengths had lost a zero. Every page says what was changed. All totals of the government's own fact sheet come out of this list as they should: 1,839 tornadoes, 60 deaths, 887 injured, 3,058 km of paths."],
  ["Canada's EF scale", "Canada took over the Enhanced Fujita scale in April 2013, with limits in steps of 5 km/h (EF1 begins at 135 km/h, in the United States at 138) and with more kinds of damage, trees above all. A tornado that damages nothing gets EF0 by default; in the United States it stays without a rating."],
  ["Canada's tracks and damage points", "235 tornadoes since 2017 have a line from the survey. For 477 the end is worked out from the start, the length and the direction; tested on those with a line, it comes out within 0.7 km in nine of ten cases. The other 237 are a dot. The project files many damage points under the wrong tornado, so they are sorted here by place, date and the name the surveyor typed."],
  ["Why not the world?", "No other country was found that has an open record with tracks. Europe's (the ESWD) may not be passed on; ask the European Severe Storms Laboratory. The Tornado Archive (Maas and others 2024) shows more than 100,000 tornadoes worldwide on one map. The deadliest tornado known struck Bangladesh on 26 April 1989 and killed an estimated 1,300 people (WMO 2017)."]];

const OTHER = {
  "Thunderstorm winds": [
    ["Reports, not a wind record", "Most speeds are estimates from damage or by eye. Since 2006 the list says which gusts were measured. More spotters, phones and houses bring more reports, so the totals grow without more wind."],
    ["Times put right in January 2027", "For 2004 the list has local time as if it were Central time, so nearly every report in the East was an hour late and in the West an hour or two early. Of 37 airports whose own coded report names the strongest gust and its minute, 33 agree with Storm Events and none with the list. Storm Events is used."],
    ["Other corrections", "640 speeds were typed in as knots although the report says miles per hour. Where both American lists count the dead and injured, the larger number stands. One gust measured inside a tornado is left out. A day runs from 12 to 12 UTC. The database of wind reports in the dataset library has every change."],
    ["The downburst on the page is a model", "Vicroy's (1991) formulas, with the storm's motion added at every height. They were checked here against the balance of mass they are built on. A real downburst grows, fades and gusts; do not design with it."]],
  Floods: [
    ["United States: one entry is one office's report", "A large storm appears once for the area of each weather office. Days and times are local standard time, as NOAA files them. Damage is NOAA's quick estimate and often far below the final cost."],
    ["Insurance paid", "Claims to the National Flood Insurance Program with a loss in the same counties and days. Homes without flood insurance and private policies are not in the file."],
    ["Depth and damage", "From 178,096 claims for single-family houses, 2012 to 2026, that give the water mark inside the house. FEMA measures it from the lowest ground beside the house, not from the floor. The older depth field mixes feet and inches and is not used. Houses without damage are missing, so losses at small depths come out too high."],
    ["The world list", "The observatory reads the news for large floods. Deaths and people displaced are the numbers of that time, and later counts can be far from them: it has 1,053 deaths for Katrina and 1,000 for Pakistan in 2022. How many floods a year has depends on what the news wrote, so do not read a trend from it. The outline is the area inside which flooding was reported, not the water itself."],
    ["What was corrected in it", "Clear slips only, each with its reason on the page of the flood and in pipeline/curated/world_flood_fixes.csv: numbers that had changed places, a toll of a whole monsoon season filed under one week, more people displaced than live in the country, four floods filed twice. In December 2026 the outlines of the last 381 reports sat three reports too far along on the observatory's site. The area on file tells which belongs to which, so they are put back here. Tsunamis are left out."],
    ["Floods and cyclones", "A flood is linked to a cyclone when the record names it, or when it was the only one of 34 kt or more that came within one degree of the outline at the time. Others that passed within about 250 km are named as close by."],
    ["Damage worldwide", "EM-DAT, the best known list of disasters worldwide, is free for research, but its terms forbid passing the data on: see emdat.be."]],
  "Winter storms": [
    ["The index", "NOAA's Regional Snowfall Index weighs the area and the people under each depth of snow, with other depths for each of six regions east of the Rockies. The West is not ranked. A storm carries the category of its worst region."],
    ["Ice", "The index knows only snow. Ice storms come from NOAA Storm Events since 1996 and are listed when they did real damage or reached far. Deaths are the direct ones; traffic and cold kill more."]],
  Wildfires: [
    ["Outlines", "Drawn by the agencies that fought the fires. Several may draw the same fire: outlines of one year that cover each other for more than half are taken as one. Before the 1980s many fires are missing, and about half of all entries have no date beyond the year."],
    ["Size", "Since 2014 the incident list gives a size, too. In 94% of the fires with both it is within 15% of the outline. Where it is larger, the outline was drawn while the fire still grew, so the list counts and the page says so. Complexes of several fires are left out where the single fires are here. For Mile 31 in Florida (2023) the list has 135,000 acres and the weather office 13,500; that is taken for a slip. Before 2014 it is the size of the outline. The national reports of 2004 to 2013 name 2,108 of those fires, and for 79% their size is within a quarter of it. Most others were reported as one complex, or went on growing after the last report."],
    ["Days", "Days are local. Since 2014 the incident list has the day of discovery. Before that it comes from NOAA's report or, for 3,622 fires, from the first mention in the national reports, which can be late: where both are known, one in ten comes more than three weeks after the discovery. Those pages say by which day it burned."],
    ["Deaths and damage", "NOAA's reports have no position. They are joined by the first fire named in the text, in the same state and year, and only if the county or the weather office fits. The forecast zones of one fire tell the same story, so people count once. A fire that burns for months is written up every month, and the largest number stands unless the text says that they add up. NOAA has a report on only 2,338 of the 13,774 fires since 1996; the pages of the others say that nothing is on file. The tolls of 31 fires come from official lists, named on the page. For the Camp fire the state has 85 deaths, NOAA 86. For Charlotte in Idaho (2012) NOAA has 472 million dollars, but that was the value of what was saved, so the number is left out."],
    ["Damage or cost", "Some weather offices, Spokane above all, file the cost of fighting a fire as its damage. Where the text speaks of that, the page says so."],
    ["Cost of fighting", "The last estimate in the incident list, often not the final one. One entry of 800 million dollars for a small fire was left out."]],
  Earthquakes: [
    ["What the catalog misses", "Around 1900 few stations recorded, so most earthquakes of magnitude 6 are missing. The magnitudes of old ones are later estimates."],
    ["Deaths and damage", "From NOAA, joined to the USGS catalog by time, place and magnitude: 2,286 entries found their partner. The 1,006 without one that did harm are kept on their own. Deaths include tsunamis, landslides and fires. Sources differ widely for some, Haiti in 2010 above all."],
    ["Lines of shaking", "Read from USGS ShakeMap. Where there is none, dashed circles show what is usual for the magnitude and depth, after Allen, Wald and Worden (2012). That is an average, and soft ground can shake far more."]],
  Tsunamis: [
    ["Which ones", "Events since 1700 that NOAA calls probable or definite. Heights come from surveys, tide gauges and eyewitnesses and are not all measured the same way."],
    ["Travel times", "Computed here from the depth of the sea alone, starting from one point. Against 1,824 arrivals measured more than three hours away in 81 tsunamis, half are within 4 percent and four in five within 10. Close to a long fault the wave comes earlier than computed."]],
  "Volcanic eruptions": [
    ["Counting", "An eruption counts in the year it began. The Smithsonian's confirmed eruptions are listed; doubtful ones are not. The index is unknown for some and a rough grade for most."],
    ["Deaths", "From NOAA, joined by volcano and time. They include tsunamis, mudflows long after, and famine."],
    ["Ash in the wind", "Smooth balls falling through a standard atmosphere and a made-up jet stream. Real ash clumps together and falls sooner."]] };

const AHEAD = [
  ["A chance, not a promise", "Of all days on which it says 30%, about 30 in 100 should bring it. Whether that is so stands on the page itself: tried on past weather first, and graded every day since it runs."],
  ["Within 25 miles", "Storms and severe wind are given for a circle of 25 miles around a place, as the Storm Prediction Center does. The chance at one house is far smaller."],
  ["Corrected with the past", "The share of forecasts with rain is not yet the chance of rain. What came at 1,967 towns and 2,714 airports in the past turns one into the other. For Alaska, Hawaii and Puerto Rico the same corrections are used, but they were not tested there."],
  ["How far it sees", "Storms and severe wind two days, snow seven, rain and gusts ten. By day ten the rain is hardly better than the usual chance of the season, and the page shows that."],
  ["What it leaves out", "Flash floods, hail, tornadoes, ice, surge and the winds of a hurricane. For those, and for every decision, go by the National Weather Service."]];
const LABS = [
  ["Solved while you watch", "Every hazard page has one simulation: a tornado, a hurricane, a downburst, a river, a wave, a fire, an earthquake, a volcano, drifting snow. The equations are solved in your browser at that moment, so every change you make has its own answer. The land, the towns and the storms in them are made up."],
  ["How they were checked", "Each solver was run against an exact solution, a laboratory result or a second method, where there was one. The numbers stand under \"How it works, and what it leaves out\" below each picture, also where they are not good."],
  ["What they are for", "To see which way things go: what a forest does to a tornado, how far from the road a snow fence has to stand, why a soft valley shakes longer. They are too simple to design with."],
  ["The research on each page", "159 papers, picked by hand to cover field work, laboratories, computer models, data and design. It is a selection, not a review, and leans toward wind. Title, first author and year of every paper were compared with the Crossref record of its DOI. The one-line findings were written from the abstracts, so read the paper before you quote it."]];

export default async function sources(room) {
  const [all, a, b, T, c, d] = await Promise.all([allStorms(), loadIf("data/losses.json", { refs: {} }), loadIf("data/tornado-losses.json", { refs: {} }), loadIf("data/tornadoes.json", null), loadIf("data/other-losses.json", { refs: {} }), loadIf("data/canada-tornado-losses.json", { refs: {} })]);
  const reports = [...Object.values(a.refs ?? {}), ...Object.values(b.refs ?? {}), ...Object.values(d.refs ?? {}), ...Object.values(c.refs ?? {})];
  const table = rows => el("div", { class: "scroll" }, el("table", {}, el("thead", {}, el("tr", {}, ["What", "Dataset", "Who keeps it", "Terms"].map(h => el("th", { scope: "col" }, h)))), el("tbody", {}, rows.map(r => el("tr", {}, r.map((v, i) => el("td", { style: { width: ["27%", "25%", "24%", "24%"][i], ...(i === 1 ? { "font-weight": 600 } : {}) } }, v)))))));
  const notes = list => el("div", { class: "plots", style: { "margin-top": "18px" } }, list.map(([h, t]) => el("div", { class: "plot" }, el("h3", {}, h), el("p", { class: "prose" }, t))));
  room.append(
    el("header", { class: "lead" }, el("h1", {}, "Sources"),
      el("p", { class: "prose" }, `Nothing in the record is original data. Hurricane tracks run through ${all.through}${T ? `, American tornadoes through ${T.through}` : ""}. If you use a number or a picture from this site in your work, cite the source listed for it, not this site. The lists were `, el("a", { href: "#trust" }, "counted again against their sources"), ", and each is there as a table.")),
    el("section", { class: "band" },
      Object.entries(DATA).map(([h, rows], k) => el("details", { open: k < 2, style: { "margin-top": "16px" } }, el("summary", { style: { "font-size": "1.3rem", "font-weight": 700, "margin-bottom": "4px" } }, h), table(rows)))),
    el("section", { class: "band blue" }, el("h2", {}, "How to read the hurricane numbers"), notes(HURRICANE)),
    el("section", { class: "band buff" }, el("h2", {}, "How to read the tornado numbers"), notes(TORNADO)),
    el("section", { class: "band blue" }, el("h2", {}, "How to read the other hazards"), Object.entries(OTHER).map(([h, list]) => el("details", { style: { "margin-top": "12px" } }, el("summary", { style: { "font-size": "1.15rem", "font-weight": 700 } }, h), notes(list)))),
    el("section", { class: "band buff" }, el("h2", {}, "How to read the simulations and the research"), notes(LABS)),
    el("section", { class: "band" }, el("h2", {}, "How to read the forecast"), notes(AHEAD)),
    el("section", { class: "band blue" }, el("h2", {}, "The fjord behind the pages"), notes(LAND)),
    el("section", { class: "band" }, el("h2", {}, "References"), el("ol", { class: "refs", style: { "margin-top": "12px" } }, Object.values(REFS).map(r => el("li", {}, cite(r)))),
      reports.length ? [el("h3", { style: { margin: "24px 0 8px" } }, "Reports behind single loss figures"), el("ol", { class: "refs" }, reports.map(r => el("li", {}, r.text + " ", el("a", { href: r.url }, r.url))))] : null));
}
