"""Builds src/assets/places-en.json: English for every name of src/assets/places.json that differs, keyed by the German one.
Usage (after build-places.mjs, with the same data): python -I scripts/build-places-en.py <cities5000.zip> <ne_admin1.geojson>
Data: GeoNames cities5000 (CC BY 4.0), Natural Earth 10m admin-1 (public domain)."""
import io, json, re, sys, unicodedata, zipfile
from pathlib import Path

ASSETS = Path(__file__).resolve().parent.parent / 'src' / 'assets'

# Hand-made, "German=English": countries, larger regions, regions across borders and land without towns.
HAND = '''
Argentinien=Argentina|Indonesien=Indonesia|Bolivien=Bolivia|Zypern=Cyprus|Indien=India|Palästina=Palestine|Libanon=Lebanon|Äthiopien=Ethiopia|Südsudan=South Sudan|Kenia=Kenya|Tansania=Tanzania|Syrien=Syria|Frankreich=France|Südkorea=South Korea|Nordkorea=North Korea|Marokko=Morocco|Westsahara=Western Sahara|Kongo-Brazzaville=Congo-Brazzaville|Kongo=Congo|Südafrika=South Africa|Emirate=Emirates|Usbekistan=Uzbekistan|Kasachstan=Kazakhstan|Tadschikistan=Tajikistan|Litauen=Lithuania|Brasilien=Brazil|Mongolei=Mongolia|Russland=Russia|Tschechien=Czechia|Deutschland=Germany|Estland=Estonia|Lettland=Latvia|Norwegen=Norway|Schweden=Sweden|Finnland=Finland|Kambodscha=Cambodia|Luxemburg=Luxembourg|Belgien=Belgium|Georgien=Georgia|Nordmazedonien=North Macedonia|Albanien=Albania|Aserbaidschan=Azerbaijan|Türkei=Turkey|Spanien=Spain|Kirgisistan=Kyrgyzstan|Armenien=Armenia|Dänemark=Denmark|Libyen=Libya|Tunesien=Tunisia|Rumänien=Romania|Ungarn=Hungary|Slowakei=Slovakia|Polen=Poland|Irland=Ireland|Großbritannien=Great Britain|Griechenland=Greece|Sambia=Zambia|Zentralafrika=Central Africa|Dschibuti=Djibouti|Österreich=Austria|Irak=Iraq|Italien=Italy|Schweiz=Switzerland|Niederlande=Netherlands|Côte d’Ivoire=Ivory Coast|Serbien=Serbia|Kroatien=Croatia|Slowenien=Slovenia|Katar=Qatar|Saudi-Arabien=Saudi Arabia|Botsuana=Botswana|Simbabwe=Zimbabwe|Bulgarien=Bulgaria|Dominikanische Republik=Dominican Republic|Tschad=Chad|Timor-Leste=East Timor|Algerien=Algeria|Mosambik=Mozambique|Ruanda=Rwanda|Bangladesch=Bangladesh|Bosnien=Bosnia|Kuba=Cuba|Kolumbien=Colombia|Moldau=Moldova|Jordanien=Jordan|Kamerun=Cameroon|Gabun=Gabon|Kanada=Canada|Mexiko=Mexico|Papua-Neuguinea=Papua New Guinea|Ägypten=Egypt|Jemen=Yemen|Mauretanien=Mauritania|Äquatorialguinea=Equatorial Guinea|Hongkong=Hong Kong|Vatikanstadt=Vatican City|Antarktis=Antarctica|Neuseeland=New Zealand|Neukaledonien=New Caledonia|Australien=Australia|Madagaskar=Madagascar|Philippinen=Philippines|Turks- und Caicosinseln=Turks and Caicos Islands|St. Pierre und Miquelon=St Pierre and Miquelon|Island=Iceland|Grönland=Greenland|Pitcairninseln=Pitcairn Islands|Französisch-Polynesien=French Polynesia|Französische Süd- und Antarktisgebiete=French Southern and Antarctic Lands|Seychellen=Seychelles|Marshallinseln=Marshall Islands|Trinidad und Tobago=Trinidad and Tobago|St. Vincent und die Grenadinen=St Vincent and the Grenadines|St. Lucia=St Lucia|Amerikanische Überseeinseln=US Minor Outlying Islands|Antigua und Barbuda=Antigua and Barbuda|St. Kitts und Nevis=St Kitts and Nevis|Amerikanische Jungferninseln=US Virgin Islands|St. Barthélemy=St Barthélemy|Britische Jungferninseln=British Virgin Islands|Jamaika=Jamaica|Kaimaninseln=Cayman Islands|Heard und McDonaldinseln=Heard Island and McDonald Islands|St. Helena=St Helena|Komoren=Comoros|São Tomé und Príncipe=São Tomé and Príncipe|Cabo Verde=Cape Verde|Ålandinseln=Åland Islands|Färöer=Faroe Islands|Britisches Territorium im Indischen Ozean=British Indian Ocean Territory|Singapur=Singapore|Spitzbergen=Svalbard|Norfolkinsel=Norfolk Island|Cookinseln=Cook Islands|Fidschi=Fiji|Wallis und Futuna=Wallis and Futuna|Salomonen=Solomon Islands|Malediven=Maldives|Mikronesien=Micronesia|Südgeorgien und die Südlichen Sandwichinseln=South Georgia and the South Sandwich Islands|Falklandinseln=Falkland Islands|Amerikanisch-Samoa=American Samoa|Nördliche Marianen=Northern Mariana Islands
|Nordfrankreich=Northern France|Elsass-Lothringen=Alsace-Lorraine|Aquitanien=Aquitaine|Okzitanien=Occitania|Burgund=Burgundy|Normandie=Normandy|Korsika=Corsica|Zentralfrankreich=Central France|Französisch-Guayana=French Guiana|Aostatal=Aosta Valley|Piemont=Piedmont|Lombardei=Lombardy|Südtirol=South Tyrol|Ligurien=Liguria|Marken=Marche|Venetien=Veneto|Friaul=Friuli|Abruzzen=Abruzzo|Apulien=Apulia|Kalabrien=Calabria|Kampanien=Campania|Latium=Lazio|Toskana=Tuscany|Sizilien=Sicily|Sardinien=Sardinia|Umbrien=Umbria|Baskenland=Basque Country|Aragonien=Aragon|Katalonien=Catalonia|Andalusien=Andalusia|Galicien=Galicia|Kastilien-León=Castile and León|Asturien=Asturias|Kantabrien=Cantabria|Kanaren=Canary Islands|Balearen=Balearic Islands|Kastilien-La Mancha=Castilla-La Mancha|Nordirland=Northern Ireland|Nordwestengland=North West England|Südwestengland=South West England|Ostschottland=Eastern Scotland|Ostengland=East of England|Nordostengland=North East England|Südschottland=Southern Scotland|Nordostschottland=North East Scotland|Südostengland=South East England|Nordengland=Northern England|Südengland=Southern England|Westengland=Western England
|Mitteleuropa=Central Europe|Westeuropa=Western Europe|Osteuropa=Eastern Europe|Europa=Europe|Nordeuropa=Northern Europe|Südosteuropa=South-East Europe|Südwesteuropa=South-West Europe|Nordwesteuropa=North-West Europe|Skandinavien=Scandinavia|Baltikum=Baltics|Balkan=Balkans|Karpaten=Carpathians|Iberien=Iberia|Britische Inseln=British Isles|Nordatlantik=North Atlantic|Kleinasien=Asia Minor|Vorderasien=Western Asia|Asien=Asia|Kaukasus=Caucasus|Levante=Levant|Zweistromland=Mesopotamia|Arabien=Arabia|Persien=Persia|Kasachensteppe=Kazakh Steppe|Zentralasien=Central Asia|Hindukusch=Hindu Kush|Südasien=South Asia|Dekkan=Deccan|Gangesebene=Ganges Plain|Hinterindien=Indochina|Südostasien=South-East Asia|Sundainseln=Sunda Islands|Nordchina=North China|Südchina=South China|Ostasien=East Asia|Mandschurei=Manchuria|Westsibirien=West Siberia|Ostsibirien=East Siberia|Nordasien=North Asia|Ferner Osten=Far East|Nordafrika=North Africa|Afrika=Africa|Nilland=Nile Valley|Westafrika=West Africa|Guineaküste=Guinea Coast|Senegambien=Senegambia|Kongobecken=Congo Basin|Zentralafrika=Central Africa|Tschadbecken=Chad Basin|Horn von Afrika=Horn of Africa|Seenland=Great Lakes|Ostafrika=East Africa|Sambesi=Zambezi|Südliches Afrika=Southern Africa|Mittlerer Westen=Midwest|Nordamerika=North America|Amerika=America|Pazifikküste=Pacific Coast|Ostküste=East Coast|Südstaaten=Deep South|Prärie=Prairies|Kanadische Arktis=Canadian Arctic|Arktis=Arctic|Mittelamerika=Central America|Karibik=Caribbean|Amazonien=Amazonia|Anden=Andes|Patagonien=Patagonia|Orinoko=Orinoco|Südamerika=South America|Melanesien=Melanesia|Polynesien=Polynesia|Ozeanien=Oceania
|Grahamland=Graham Land|Palmerland=Palmer Land|Ellsworthland=Ellsworth Land|Marie-Byrd-Land=Marie Byrd Land|Edward-VII.-Land=King Edward VII Land|Coatsland=Coats Land|Filchner-Schelfeis=Filchner Ice Shelf|Berkner-Insel=Berkner Island|Königin-Maud-Land=Queen Maud Land|Neuschwabenland=New Swabia|Enderbyland=Enderby Land|Kempland=Kemp Land|Mac-Robertson-Land=Mac. Robertson Land|Prinzessin-Elisabeth-Land=Princess Elizabeth Land|Kaiser-Wilhelm-II.-Land=Kaiser Wilhelm II Land|Königin-Mary-Land=Queen Mary Land|Wilkesland=Wilkes Land|Adélieland=Adélie Land|Georg-V.-Land=George V Land|Oatesland=Oates Land|Viktorialand=Victoria Land|Ross-Schelfeis=Ross Ice Shelf|Transantarktisches Gebirge=Transantarctic Mountains|Polarplateau=Polar Plateau|Wostok=Vostok|Thurston-Insel=Thurston Island|Alexander-I.-Insel=Alexander Island|Franz-Josef-Land=Franz Josef Land|Sewernaja Semlja=Severnaya Zemlya|Taimyr=Taymyr|Nowaja Semlja=Novaya Zemlya|Matotschkin=Matochkin|Neusibirische Inseln=New Siberian Islands|Wrangelinsel=Wrangel Island|Nordostland=Nordaustlandet|Peary-Land=Peary Land|Knud-Rasmussen-Land=Knud Rasmussen Land|König-Friedrich-VIII.-Land=King Frederick VIII Land|König-Christian-X.-Land=King Christian X Land|Melville-Bucht=Melville Bay|Grönlandeis=Greenland Ice Sheet|Kong-Frederik-VI.-Küste=King Frederick VI Coast|Ellesmere-Insel=Ellesmere Island|Axel-Heiberg-Insel=Axel Heiberg Island|Devon-Insel=Devon Island|Baffininsel=Baffin Island|Brodeur-Halbinsel=Brodeur Peninsula|Victoria-Insel=Victoria Island|Banksinsel=Banks Island|Melville-Insel=Melville Island|Prince-of-Wales-Insel=Prince of Wales Island|Southampton-Insel=Southampton Island|Barrenlands=Barren Lands|Brookskette=Brooks Range|Libysche Wüste=Libyan Desert|Rub al-Chali=Rub' al Khali|Große Sandwüste=Great Sandy Desert|Gibsonwüste=Gibson Desert|Große Victoria-Wüste=Great Victoria Desert|Simpsonwüste=Simpson Desert|Tschuktschen=Chukchi|Ewenken=Evenkia|Jamal=Yamal|Azoren=Azores|Südgeorgien=South Georgia|Delsberg=Delémont
|Patras=Patras|Heraklion=Heraklion|Kampong Speu=Kampong Speu|Süd-Libanon=South Lebanon|Zentralmakedonien=Central Macedonia|Ostprovinz=Eastern Province
'''
hand = dict(item.strip().split('=', 1) for item in HAND.split('|') if item.strip())

book = json.load(io.open(ASSETS / 'places.json', encoding='utf-8'))
towns, units, countries = book['towns'], book['units'], book['countries']
used = {t[0] for t in towns} | {u[0] for u in units} | set(countries) | {s for a in book['areas'] for s in a[:3]}

def fold(s):
    s = unicodedata.normalize('NFD', s.replace('Sankt ', 'St. '))
    return re.sub(r"['’ʼ.-]", ' ', ''.join(c for c in s if not unicodedata.combining(c))).lower().strip()

# --- parts of countries: name_de -> name_en, cleaned the way build-places.mjs cleans the German one
KIND_DE = r'^(Kanton|Département|Bezirk|Gemeinde|Gouvernement|Präfektur|Rajon|Okrug|Autonomer Kreis der|Autonomes Gebiet|Autonome Gemeinschaft|Autonome Republik|Autonome|Republik|Gebiet|Stadtgemeinde|Gespanschaft|Komitat|Woiwodschaft|Qark|Opština|Kreis|Landkreis|Provinz|Oblast|Region|Distrikt|Kommune|Freistaat|Freie Hansestadt|Verwaltungsregion|Bundesstaat) '
TAIL_DE = r' (Kommunia|Province|County|District|Region|\(.*\))$'
def clean_de(s):
    return re.sub(TAIL_DE, '', re.sub(KIND_DE, '', s.replace('Nordost-Grönland-Nationalpark', 'Nordostgrönland'))).strip()
def clean_en(full):
    s = re.sub(r'^((Autonomous )?(Canton|Province|Department|Region|Republic|District|Municipality|Governorate|State|County|City) of( the)?|Free State of|Free Hanseatic City of) ', '', full)
    return re.sub(r' (Autonomous )?(Province|County|District|Region|Governorate|Oblast|Prefecture|Department|Municipality|Parish|Canton|Voivodeship|State|Aimag|Quarter|Regional Corporation|Community Development Council)$|\s*\(.*\)$', '', s).strip()
    # "South Province" must not become "South".
    return full if re.fullmatch(r'(North|South|East|West|Central)(ern)?( (East|West)(ern)?)?', s) else s

english = {}
unit_names = {u[0] for u in units}
seen = set()
for f in json.load(io.open(sys.argv[2], encoding='utf-8'))['features']:
    p = f['properties']
    de = clean_de(p.get('name_de') or p.get('name') or '')
    if de not in unit_names or de in seen:
        continue
    seen.add(de)
    en = clean_en(p.get('name_en') or '')
    if en and fold(en) != fold(de):
        english[de] = en

# --- towns: where German has its own name or spelling, GeoNames' own name is the English one
rows = {}
with zipfile.ZipFile(sys.argv[1]) as z:
    for line in z.read('cities5000.txt').decode('utf-8').split('\n'):
        f = line.split('\t')
        if len(f) > 14 and f[6] == 'P':
            key = (round(float(f[5]), 2), round(float(f[4]), 2))
            if key not in rows or int(f[14]) > rows[key][1]:
                rows[key] = (f[1], int(f[14]))
first = set()
for name, lng, lat in towns:  # largest first: where two towns share a German name, the bigger one decides
    if name in first:
        continue
    first.add(name)
    found = rows.get((lng, lat))
    if not found:
        continue
    orig = re.sub(r' \(.*\)$', '', found[0])
    # A mere cut ("Frankfurt am Main" -> "Frankfurt") is no translation.
    if not fold(orig).startswith(fold(name)):
        english[name] = orig
    else:
        english.pop(name, None)  # a part of a country of the same name: the town's spelling wins

english.update({k: v for k, v in hand.items()})
used |= set(hand)
# "Norddeutschland", "USA-Nord" is handled by englishName(): only the glued form needs entries.
SIDES = {'Nord': 'Northern', 'Süd': 'Southern', 'Ost': 'Eastern', 'West': 'Western'}
for country in countries:
    if re.fullmatch(r'[A-ZÄÖÜ][a-zäöüß]+', country) and country != 'Großbritannien':
        for de, en in SIDES.items():
            glued = de + country.lower()
            english.setdefault(glued, f'{en} {hand.get(country, country)}')
            used.add(glued)

result = {k: v for k, v in sorted(english.items()) if k != v and k in used}
io.open(ASSETS / 'places-en.json', 'w', encoding='utf-8', newline='\n').write(json.dumps(result, ensure_ascii=False, separators=(',', ':')) + '\n')
print(len(result), 'names,', (ASSETS / 'places-en.json').stat().st_size // 1024, 'KB; hand entries unused:', sorted(set(hand) - {t[0] for t in towns} - unit_names - set(countries) - {s for a in book['areas'] for s in a[:3]})[:40])
