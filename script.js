// $("#id") — короткая запись document.querySelector("#id")
const $ = (selector) => document.querySelector(selector);

let currentCity = null; // город, который сейчас на экране
let favorites = JSON.parse(localStorage.getItem("favorites")) || []; // избранные из памяти браузера

// ===== 1. Код погоды → текст, эмодзи и тип (дождь/снег) =====
function getWeather(code) {
  if (code == null) return { text: "—", emoji: "❔" };
  if (code === 0) return { text: "Ясно", emoji: "☀️" };
  if (code <= 2) return { text: "Переменная облачность", emoji: "⛅" };
  if (code === 3) return { text: "Пасмурно", emoji: "☁️" };
  if (code <= 48) return { text: "Туман", emoji: "🌫️" };
  if (code <= 57) return { text: "Морось", emoji: "🌦️", type: "rain" };
  if (code <= 67) return { text: "Дождь", emoji: "🌧️", type: "rain" };
  if (code <= 77) return { text: "Снег", emoji: "❄️", type: "snow" };
  if (code <= 82) return { text: "Ливень", emoji: "🌧️", type: "rain" };
  if (code <= 86) return { text: "Снегопад", emoji: "🌨️", type: "snow" };
  return { text: "Гроза", emoji: "⛈️", type: "rain" };
}

// ===== 2. Загрузка и ошибки =====
// run() показывает «Загрузка…», выполняет задачу и ловит ошибки
async function run(task) {
  $("#loader").classList.remove("hidden");
  $("#result").classList.add("hidden");
  $("#error").classList.add("hidden");
  try {
    await task();
  } catch (err) {
    showError(err.message || "Что-то пошло не так");
  }
  $("#loader").classList.add("hidden");
}

function showError(text) {
  $("#error").textContent = text;
  $("#error").classList.remove("hidden");
}

// ===== 3. Получаем данные из API =====
// Шаг 1: название города → координаты
async function searchCity(name) {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=ru`;
  const data = await (await fetch(url)).json();
  const place = data.results?.[0];
  if (!place) throw new Error("Город не найден");
  await loadWeather(place);
}

// Шаг 2: координаты → погода
async function loadWeather(place) {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
    `&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
    `&wind_speed_unit=ms&timezone=auto`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Не удалось получить погоду");
  const data = await res.json();

  currentCity = place;
  showCurrent(place, data);
  showAdvice(data);
  showForecast(data.daily);
  updateHeart();
  $("#result").classList.remove("hidden");
}

// Геолокация: координаты из браузера → название города → погода
async function weatherByCoords({ latitude, longitude }) {
  const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=ru`;
  const info = await (await fetch(url)).json();
  await loadWeather({
    name: info.city || info.locality || "Моё местоположение",
    country: info.countryName,
    latitude,
    longitude,
  });
}

// ===== 4. Показываем результат на странице =====
function showCurrent(place, data) {
  const c = data.current;
  const w = getWeather(c.weather_code);

  $("#cityName").textContent = place.name + (place.country ? ", " + place.country : "");
  $("#temperature").textContent = Math.round(c.temperature_2m) + "°C";
  $("#weatherText").textContent = w.text;
  $("#weatherEmoji").textContent = w.emoji;
  $("#feels").textContent = Math.round(c.apparent_temperature) + "°C";
  $("#wind").textContent = c.wind_speed_10m;
  $("#humidity").textContent = c.relative_humidity_2m;
  $("#timezone").textContent = data.timezone;
  $("#updated").textContent = new Date().toLocaleString("ru-RU");
}

// Советы: что надеть и брать ли зонт
function showAdvice(data) {
  const feels = data.current.apparent_temperature; // «ощущается как»
  const wind = data.current.wind_speed_10m;
  const type = getWeather(data.current.weather_code).type; // "rain", "snow" или пусто
  const rainChance = data.daily.precipitation_probability_max[0]; // вероятность осадков сегодня, %

  // Одежда — по температуре
  let clothes;
  if (feels <= -15) clothes = "Очень холодно: пуховик, шапка, шарф, перчатки.";
  else if (feels <= -5) clothes = "Холодно: зимняя куртка, шапка и перчатки.";
  else if (feels <= 5) clothes = "Прохладно: тёплая куртка и шарф.";
  else if (feels <= 12) clothes = "Свежо: лёгкая куртка или худи.";
  else if (feels <= 20) clothes = "Комфортно: футболка и лёгкая кофта.";
  else if (feels <= 27) clothes = "Тепло: футболка, шорты или лёгкие брюки.";
  else clothes = "Жарко: лёгкая одежда, головной убор и вода.";
  if (wind >= 10) clothes += " Сильный ветер — нужна ветровка.";

  // Зонт — по типу погоды и вероятности осадков
  let umbrella;
  if (type === "rain" || rainChance >= 50) umbrella = `Да, возьмите зонт (осадки: ${rainChance}%).`;
  else if (type === "snow") umbrella = "Идёт снег: зонт не нужен, нужен капюшон.";
  else if (rainChance >= 30) umbrella = `Дождь возможен (${rainChance}%), зонт лучше взять.`;
  else umbrella = `Зонт не нужен (осадки: ${rainChance}%).`;

  $("#clothesText").textContent = clothes;
  $("#umbrellaText").textContent = umbrella;
}

// Прогноз на 5 дней
function showForecast(daily) {
  $("#forecast").innerHTML = daily.time
    .slice(0, 5)
    .map((day, i) => {
      const w = getWeather(daily.weather_code[i]);
      const date = new Date(day + "T00:00:00").toLocaleDateString("ru-RU", {
        weekday: "short",
        day: "numeric",
        month: "short",
      });
      return `
        <div class="card-day ${i === 0 ? "today" : ""}">
          <div class="date">${date}</div>
          <div class="emoji">${w.emoji}</div>
          <div class="text">${w.text}</div>
          <div class="temps">${Math.round(daily.temperature_2m_min[i])}° / ${Math.round(daily.temperature_2m_max[i])}°</div>
        </div>`;
    })
    .join("");
}

// ===== 5. Избранные города =====
// Сохранить список в браузере и перерисовать
function updateFavorites() {
  localStorage.setItem("favorites", JSON.stringify(favorites));
  showFavorites();
  updateHeart();
}

// Сердечко: ♥ если город уже в избранном, иначе ♡
function updateHeart() {
  const isFav = favorites.some((f) => f.name === currentCity?.name);
  $("#favBtn").textContent = isFav ? "♥" : "♡";
  $("#favBtn").classList.toggle("active", isFav);
}

// Рисуем список избранных
function showFavorites() {
  const list = $("#favList");
  list.innerHTML = "";

  if (favorites.length === 0) {
    list.innerHTML = `<li class="empty">Пока пусто. Нажмите ♡ рядом с городом, чтобы добавить.</li>`;
    return;
  }

  favorites.forEach((place) => {
    const li = document.createElement("li");
    li.className = "fav-item";
    li.innerHTML = `
      <button class="fav-open">
        <span class="fav-name">${place.name}</span>
        <span class="fav-country">${place.country || ""}</span>
      </button>
      <span class="fav-temp"></span>
      <button class="fav-remove" aria-label="Убрать из избранного">×</button>`;

    // клик по городу — открыть погоду
    li.querySelector(".fav-open").addEventListener("click", () => run(() => loadWeather(place)));
    // клик по × — удалить из списка
    li.querySelector(".fav-remove").addEventListener("click", () => {
      favorites = favorites.filter((f) => f !== place);
      updateFavorites();
    });

    list.appendChild(li);
    showFavTemp(place, li.querySelector(".fav-temp"));
  });
}

// Текущая температура рядом с городом в списке
async function showFavTemp(place, el) {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,weather_code`;
    const data = await (await fetch(url)).json();
    el.textContent = getWeather(data.current.weather_code).emoji + " " + Math.round(data.current.temperature_2m) + "°C";
  } catch (e) {
    // нет интернета — просто оставляем пусто
  }
}

// ===== 6. Кнопки =====
$("#searchBtn").addEventListener("click", () => {
  const city = $("#cityInput").value.trim();
  if (!city) return showError("Введите название города");
  run(() => searchCity(city));
});

$("#cityInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") $("#searchBtn").click();
});

$("#geoBtn").addEventListener("click", () => {
  navigator.geolocation.getCurrentPosition(
    (pos) => run(() => weatherByCoords(pos.coords)),
    () => showError("Не удалось определить местоположение. Разрешите доступ в браузере.")
  );
});

$("#favBtn").addEventListener("click", () => {
  if (favorites.some((f) => f.name === currentCity.name)) {
    favorites = favorites.filter((f) => f.name !== currentCity.name);
  } else {
    favorites.push(currentCity);
  }
  updateFavorites();
});

// ===== 7. Старт =====
showFavorites();
run(() => searchCity("Bishkek"));