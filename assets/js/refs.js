// Every reference the site cites, in one place. Each was checked against the publisher,
// the agency or the dataset's own metadata before it went in.

import { el } from "./state.js";

const doi = d => "https://doi.org/" + d;
export const REFS = {
  ibtracs: { text: "Gahtan, J., K. R. Knapp, C. J. Schreck, H. J. Diamond, J. P. Kossin and M. C. Kruk, 2024: International Best Track Archive for Climate Stewardship (IBTrACS) Project, Version 4r01. NOAA National Centers for Environmental Information.", url: doi("10.25921/82ty-9e16") },
  ibtracsPaper: { text: "Knapp, K. R., M. C. Kruk, D. H. Levinson, H. J. Diamond and C. J. Neumann, 2010: The International Best Track Archive for Climate Stewardship (IBTrACS): Unifying tropical cyclone best track data. Bulletin of the American Meteorological Society, 91, 363–376.", url: doi("10.1175/2009BAMS2755.1") },
  hurdat: { text: "Landsea, C. W., and J. L. Franklin, 2013: Atlantic hurricane database uncertainty and presentation of a new database format. Monthly Weather Review, 141, 3576–3592.", url: doi("10.1175/MWR-D-12-00254.1") },
  undercount: { text: "Landsea, C. W., G. A. Vecchi, L. Bengtsson and T. R. Knutson, 2010: Impact of duration thresholds on Atlantic tropical cyclone counts. Journal of Climate, 23, 2508–2519.", url: doi("10.1175/2009JCLI3034.1") },
  gridsat: { text: "Knapp, K. R., and NOAA CDR Program, 2014: NOAA Climate Data Record (CDR) of Gridded Satellite Data from ISCCP B1 (GridSat-B1) 11 micron Brightness Temperature, Version 2. NOAA National Centers for Environmental Information.", url: doi("10.7289/V59P2ZKR") },
  gridsatPaper: { text: "Knapp, K. R., and Coauthors, 2011: Globally gridded satellite observations for climate studies. Bulletin of the American Meteorological Society, 92, 893–907.", url: doi("10.1175/2011BAMS3039.1") },
  gibs: { text: "Daily true-color imagery: we acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System (ESDIS).", url: "https://www.earthdata.nasa.gov/gibs" },
  eri: { text: "NOAA Emergency Response Imagery. National Geodetic Survey, Remote Sensing Division. Registry of Open Data on AWS.", url: "https://registry.opendata.aws/noaa-eri/" },
  ncei: { text: "NOAA National Centers for Environmental Information, 2025: U.S. Billion-Dollar Weather and Climate Disasters.", url: doi("10.25921/stkw-7w73") },
  nfip: { text: "Federal Emergency Management Agency (FEMA), OpenFEMA Dataset: NFIP Redacted Claims - v3. This product uses the Federal Emergency Management Agency's OpenFEMA API, but is not endorsed by FEMA. The Federal Government or FEMA cannot vouch for the data or analyses derived from these data after the data have been retrieved from the Agency's website(s).", url: "https://www.fema.gov/openfema-data-page/nfip-redacted-claims-v3" },
  holland: { text: "Holland, G. J., 1980: An analytic model of the wind and pressure profiles in hurricanes. Monthly Weather Review, 108, 1212–1218.", url: doi("10.1175/1520-0493(1980)108<1212:AAMOTW>2.0.CO;2") },
  lin: { text: "Lin, N., and D. Chavas, 2012: On hurricane parametric wind and applications in storm surge modeling. Journal of Geophysical Research: Atmospheres, 117, D09120.", url: doi("10.1029/2011JD017126") },
  zhang: { text: "Zhang, J. A., and E. W. Uhlhorn, 2012: Hurricane sea surface inflow angle and an observation-based parametric model. Monthly Weather Review.", url: doi("10.1175/MWR-D-11-00339.1") },
  willoughby: { text: "Willoughby, H. E., R. W. R. Darling and M. E. Rahn, 2006: Parametric representation of the primary hurricane vortex. Part II: A new family of sectionally continuous profiles. Monthly Weather Review, 134, 1102–1120.", url: doi("10.1175/MWR3106.1") },
  harper: { text: "Harper, B. A., J. D. Kepert and J. D. Ginger, 2010: Guidelines for converting between various wind averaging periods in tropical cyclone conditions. World Meteorological Organization, WMO/TD-No. 1555.", url: "https://www.systemsengineeringaustralia.com.au/download/WMO_TC_Wind_Averaging_27_Aug_2010.pdf" },

  // tornadoes
  spcList: { text: "NOAA Storm Prediction Center: Severe Weather Database, U.S. tornadoes 1950 onward.", url: "https://www.spc.noaa.gov/wcm/" },
  stormEvents: { text: "NOAA National Centers for Environmental Information: Storm Events Database.", url: "https://www.ncei.noaa.gov/products/storm-events-database" },
  agee: { text: "Agee, E., and S. Childs, 2014: Adjustments in tornado counts, F-scale intensity, and path width for assessing significant tornado destruction. Journal of Applied Meteorology and Climatology, 53 (6), 1494–1505.", url: doi("10.1175/JAMC-D-13-0235.1") },
  edwards: { text: "Edwards, R., H. E. Brooks and H. Cohn, 2021: Changes in tornado climatology accompanying the enhanced Fujita scale. Journal of Applied Meteorology and Climatology, 60 (10), 1465–1482.", url: doi("10.1175/JAMC-D-21-0058.1") },
  lyza: { text: "Lyza, A. W., H. E. Brooks and M. J. Krocak, 2025: Where have the EF5s gone? A closer look at the \"drought\" of the most violent tornadoes in the United States. Bulletin of the American Meteorological Society, 106 (8), E1708–E1716.", url: doi("10.1175/BAMS-D-24-0066.1") },
  lombardo: { text: "Lombardo, F. T., and others, 2023: An approach for assessing misclassification of tornado characteristics using damage. Journal of Applied Meteorology and Climatology, 62 (6), 781–799.", url: "https://repository.library.noaa.gov/view/noaa/60493" },
  dat: { text: "NOAA National Weather Service: Damage Assessment Toolkit. Damage points, track lines and photos of storm surveys.", url: "https://services.dat.noaa.gov/arcgis/rest/services/nws_damageassessmenttoolkit/DamageViewer/FeatureServer" },
  nexrad: { text: "NOAA National Weather Service, Radar Operations Center, 1991: NOAA Next Generation Radar (NEXRAD) Level 2 Base Data. NOAA National Centers for Environmental Information. Read here from the archive on Amazon Web Services kept by Unidata.", url: doi("10.7289/V5W9574V") },
  pyart: { text: "Helmus, J. J., and S. M. Collis, 2016: The Python ARM Radar Toolkit (Py-ART), a library for working with weather radar data in the Python programming language. Journal of Open Research Software, 4, e25. Its way of unfolding velocity is used here, and its output was used to check the reader.", url: doi("10.5334/jors.119") },
  efscale: { text: "Wind Science and Engineering Center, 2006: A recommendation for an Enhanced Fujita scale (EF-scale). Texas Tech University, Lubbock, Texas.", url: "https://www.spc.noaa.gov/efscale/ef-ttu.pdf" },
  wurman: { text: "Wurman, J., K. Kosiba, T. White and P. Robinson, 2021: Supercell tornadoes are much stronger and wider than damage-based ratings indicate. Proceedings of the National Academy of Sciences, 118 (14), e2021535118.", url: doi("10.1073/pnas.2021535118") },
  gillmeier: { text: "Gillmeier, S., M. Sterling, H. Hemida and C. J. Baker, 2018: A reflection on analytical tornado-like vortex flow field models. Journal of Wind Engineering and Industrial Aerodynamics, 174, 10–27.", url: doi("10.1016/j.jweia.2017.12.017") },
  baker: { text: "Baker, C. J., and M. Sterling, 2017: Modelling wind fields and debris flight in tornadoes. Journal of Wind Engineering and Industrial Aerodynamics, 168, 312–321.", url: doi("10.1016/j.jweia.2017.06.017") },
  karstens: { text: "Karstens, C. D., W. A. Gallus, B. D. Lee and C. A. Finley, 2013: Analysis of tornado-induced tree fall using aerial photography from the Joplin, Missouri, and Tuscaloosa–Birmingham, Alabama, tornadoes of 2011. Journal of Applied Meteorology and Climatology, 52 (5).", url: doi("10.1175/JAMC-D-12-0206.1") },
  holmes: { text: "Holmes, J. D., C. W. Letchford and N. Lin, 2006: Investigations of plate-type windborne debris. Part II: Computed trajectories. Journal of Wind Engineering and Industrial Aerodynamics, 94, 21–39.", url: doi("10.1016/j.jweia.2005.10.002") },
  night: { text: "Ashley, W. S., A. J. Krmenec and R. Schwantes, 2008: Vulnerability due to nocturnal tornadoes. Weather and Forecasting, 23, 795–807.", url: doi("10.1175/2008WAF2222132.1") },
  thom: { text: "Thom, H. C. S., 1963: Tornado probabilities. Monthly Weather Review, 91 (10), 730–736.", url: doi("10.1175/1520-0493(1963)091<0730:TP>2.3.CO;2") },
  archive: { text: "Maas, M., T. Supinie, A. Berrington, S. Emmerson, A. Aidala and M. Gavan, 2024: The Tornado Archive: Compiling and visualizing a worldwide, digitized tornado database. Bulletin of the American Meteorological Society, 105 (7), E1137–E1152.", url: doi("10.1175/BAMS-D-23-0123.1") },
  wmoDeaths: { text: "World Meteorological Organization, 2017: WMO determines highest death tolls from tropical cyclones, tornadoes, lightning and hailstorms.", url: "https://wmo.int/node/24439" },
  geonames: { text: "GeoNames geographical database, places of 1,000 people or more. Creative Commons Attribution 4.0.", url: "https://www.geonames.org/" },
  hls: { text: "Harmonized Landsat and Sentinel-2 surface reflectance, 30 m, served by NASA's Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System (ESDIS).", url: "https://www.earthdata.nasa.gov/gibs" },
  sentinel: { text: "Contains modified Copernicus Sentinel data. Sentinel-2 Level-2A, read from the Registry of Open Data on AWS.", url: "https://registry.opendata.aws/sentinel-2-l2a-cogs/" },
};
export const cite = r => [r.text + " ", el("a", { href: r.url }, r.url.replace("https://doi.org/", "doi:"))];
