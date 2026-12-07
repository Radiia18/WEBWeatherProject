// $ — короткая функция для поиска элемента страницы по CSS-селектору.
const $ = (selector) => document.querySelector(selector);

// Здесь будет объект текущего города, после того как пользователь выберет его.
let currentCity = null;
// Загружаем избранное из памяти браузера; если там ничего нет, начинаем с пустого списка.
let favorites = JSON.parse(localStorage.getItem("favorites")) || [];

// ===== 1. Код погоды → текст, эмодзи и тип (дождь/снег) =====
// Переводит числовой погодный код Open-Meteo в понятное описание и эмодзи.
function getWeather(code) {
  // Если код отсутствует, показываем прочерк и вопросительный знак.
  if (code == null) return { text: "—", emoji: "❔" };
  // Код 0 означает ясное небо.
  if (code === 0) return { text: "Ясно", emoji: "☀️" };
  // Коды 1 и 2 означают небольшую или переменную облачность.
  if (code <= 2) return { text: "Переменная облачность", emoji: "⛅" };
  // Код 3 означает пасмурную погоду.
  if (code === 3) return { text: "Пасмурно", emoji: "☁️" };
  // Коды до 48 включительно относятся к туману и связанным с ним условиям.
  if (code <= 48) return { text: "Туман", emoji: "🌫️" };
  // Коды до 57 включительно описывают морось; type нужен логике советов.
  if (code <= 57) return { text: "Морось", emoji: "🌦️", type: "rain" };
  // Коды до 67 включительно означают дождь.
  if (code <= 67) return { text: "Дождь", emoji: "🌧️", type: "rain" };
  // Коды до 77 включительно означают снег.
  if (code <= 77) return { text: "Снег", emoji: "❄️", type: "snow" };
  // Коды до 82 включительно описывают ливни.
  if (code <= 82) return { text: "Ливень", emoji: "🌧️", type: "rain" };
  // Коды до 86 включительно означают снегопад.
  if (code <= 86) return { text: "Снегопад", emoji: "🌨️", type: "snow" };
  // Остальные коды в этой таблице отображаются как гроза.
  return { text: "Гроза", emoji: "⛈️", type: "rain" };
}

// ===== 2. Загрузка и ошибки =====
// Запускает переданную асинхронную задачу, показывает загрузку и ловит ошибки.
async function run(task) {
  // Показываем надпись «Загрузка…».
  $("#loader").classList.remove("hidden");
  // Скрываем прошлый результат, пока загружаются новые данные.
  $("#result").classList.add("hidden");
  // Скрываем прошлую ошибку перед новой попыткой.
  $("#error").classList.add("hidden");
  try {
    // Ждём завершения переданной задачи, например поиска города.
    await task();
  } catch (err) {
    // Если задача завершилась ошибкой, показываем её текст или запасное сообщение.
    showError(err.message || "Что-то пошло не так");
  }
  // После завершения задачи или обработки ошибки скрываем индикатор загрузки.
  $("#loader").classList.add("hidden");
}

// Показывает сообщение об ошибке на странице.
function showError(text) {
  // Вставляем текст ошибки в элемент с id="error".
  $("#error").textContent = text;
  // Убираем класс hidden, чтобы сообщение стало видимым.
  $("#error").classList.remove("hidden");
}

// ===== 3. Получаем данные из API =====
// Шаг 1: по названию города получаем координаты.
async function searchCity(name) {
  // Создаём адрес запроса; encodeURIComponent безопасно помещает название города в URL.
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=ru`;
  // fetch получает ответ сервера, а json() читает его тело как JSON.
  const data = await (await fetch(url)).json();
  // Берём первый найденный город; ?. не даст ошибке возникнуть, если results отсутствует.
  const place = data.results?.[0];
  // Если город не найден, создаём ошибку для обработки функцией run().
  if (!place) throw new Error("Город не найден");
  // Передаём найденный город в функцию загрузки погоды.
  await loadWeather(place);
}

// Шаг 2: по координатам получаем погоду.
async function loadWeather(place) {
  // Собираем адрес API с координатами и нужными параметрами текущей погоды.
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
    `&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
    `&wind_speed_unit=ms&timezone=auto`;
  // Отправляем запрос прогноза и ждём HTTP-ответа.
  const res = await fetch(url);
  // Проверяем успешность HTTP-ответа; при ошибке запускаем обработчик catch в run().
  if (!res.ok) throw new Error("Не удалось получить погоду");
  // Читаем тело успешного ответа и преобразуем JSON в объект.
  const data = await res.json();

  // Запоминаем выбранный город как текущий.
  currentCity = place;
  // Показываем текущие условия и основные данные города.
  showCurrent(place, data);
  // Рассчитываем текстовые советы об одежде и зонте.
  showAdvice(data);
  // Создаём карточки прогноза из дневных данных.
  showForecast(data.daily);
  // Обновляем значок избранного для текущего города.
  updateHeart();
  // Показываем секцию результата после того, как данные заполнены.
  $("#result").classList.remove("hidden");
}

// Геолокация: получаем координаты браузера, определяем название места и загружаем погоду.
async function weatherByCoords({ latitude, longitude }) {
  // Создаём запрос обратного геокодирования: координаты превращаются в название места.
  const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=ru`;
  // Запрашиваем данные о месте и читаем ответ в формате JSON.
  const info = await (await fetch(url)).json();
  // Передаём координаты и найденные названия в ту же функцию загрузки погоды.
  await loadWeather({
    // Используем название города, района или запасную подпись, если названия нет.
    name: info.city || info.locality || "Моё местоположение",
    // Передаём название страны, если сервис его вернул.
    country: info.countryName,
    // Сохраняем широту, полученную от браузера.
    latitude,
    // Сохраняем долготу, полученную от браузера.
    longitude,
  });
}

// ===== 4. Показываем результат на странице =====
// Заполняет элементы страницы текущими погодными данными.
function showCurrent(place, data) {
  // Сокращённая переменная для раздела текущей погоды в ответе API.
  const c = data.current;
  // Получаем текст и эмодзи для погодного кода.
  const w = getWeather(c.weather_code);

  // Показываем название города и добавляем страну, если она есть.
  $("#cityName").textContent = place.name + (place.country ? ", " + place.country : "");
  // Округляем температуру и добавляем обозначение градусов Цельсия.
  $("#temperature").textContent = Math.round(c.temperature_2m) + "°C";
  // Показываем текстовое описание погоды.
  $("#weatherText").textContent = w.text;
  // Показываем эмодзи погоды.
  $("#weatherEmoji").textContent = w.emoji;
  // Показываем округлённую ощущаемую температуру.
  $("#feels").textContent = Math.round(c.apparent_temperature) + "°C";
  // Показываем скорость ветра.
  $("#wind").textContent = c.wind_speed_10m;
  // Показываем влажность воздуха.
  $("#humidity").textContent = c.relative_humidity_2m;
  // Показываем часовой пояс из ответа API.
  $("#timezone").textContent = data.timezone;
  // Показываем время обновления по настройкам русского языка браузера.
  $("#updated").textContent = new Date().toLocaleString("ru-RU");
}

// Советы: что надеть и брать ли зонт.
function showAdvice(data) {
  // Берём ощущаемую температуру для выбора одежды.
  const feels = data.current.apparent_temperature; // «ощущается как»
  // Берём скорость ветра, чтобы при необходимости добавить совет о ветровке.
  const wind = data.current.wind_speed_10m;
  // Получаем тип погоды: дождь, снег или отсутствие такого типа.
  const type = getWeather(data.current.weather_code).type; // "rain", "snow" или пусто
  // Берём максимальную вероятность осадков на сегодня в процентах.
  const rainChance = data.daily.precipitation_probability_max[0]; // вероятность осадков сегодня, %

  // Одежда — по температуре.
  // Здесь будет текст совета об одежде.
  let clothes;
  // Для очень низкой температуры советуем максимально тёплую одежду.
  if (feels <= -15) clothes = "Очень холодно: пуховик, шапка, шарф, перчатки.";
  // Для холода советуем зимнюю куртку, шапку и перчатки.
  else if (feels <= -5) clothes = "Холодно: зимняя куртка, шапка и перчатки.";
  // Для прохлады советуем тёплую куртку и шарф.
  else if (feels <= 5) clothes = "Прохладно: тёплая куртка и шарф.";
  // Для свежей погоды советуем лёгкую куртку или худи.
  else if (feels <= 12) clothes = "Свежо: лёгкая куртка или худи.";
  // При умеренной температуре предлагаем футболку и лёгкую кофту.
  else if (feels <= 20) clothes = "Комфортно: футболка и лёгкая кофта.";
  // В тёплую погоду подойдёт лёгкая одежда.
  else if (feels <= 27) clothes = "Тепло: футболка, шорты или лёгкие брюки.";
  // При более высокой температуре советуем лёгкую одежду, головной убор и воду.
  else clothes = "Жарко: лёгкая одежда, головной убор и вода.";
  // Дописываем предупреждение о ветровке, если ветер сильный.
  if (wind >= 10) clothes += " Сильный ветер — нужна ветровка.";

  // Зонт — по типу погоды и вероятности осадков.
  // Здесь будет текст совета про зонт.
  let umbrella;
  // Если ожидается дождь или вероятность осадков не меньше 50%, советуем зонт.
  if (type === "rain" || rainChance >= 50) umbrella = `Да, возьмите зонт (осадки: ${rainChance}%).`;
  // При снеге вместо зонта советуем капюшон.
  else if (type === "snow") umbrella = "Идёт снег: зонт не нужен, нужен капюшон.";
  // При вероятности осадков от 30% советуем взять зонт на всякий случай.
  else if (rainChance >= 30) umbrella = `Дождь возможен (${rainChance}%), зонт лучше взять.`;
  // Иначе сообщаем, что зонт не нужен.
  else umbrella = `Зонт не нужен (осадки: ${rainChance}%).`;

  // Вставляем совет об одежде в соответствующий элемент страницы.
  $("#clothesText").textContent = clothes;
  // Вставляем совет про зонт в соответствующий элемент страницы.
  $("#umbrellaText").textContent = umbrella;
}

// Прогноз на 5 дней.
function showForecast(daily) {
  // Очищаем старое содержимое и создаём разметку для первых пяти дней.
  $("#forecast").innerHTML = daily.time
    // Оставляем только первые пять дат прогноза.
    .slice(0, 5)
    // Для каждой даты строим HTML-карточку.
    .map((day, i) => {
      // Получаем описание и эмодзи погоды этого дня.
      const w = getWeather(daily.weather_code[i]);
      // Превращаем дату в короткую строку на русском языке.
      const date = new Date(day + "T00:00:00").toLocaleDateString("ru-RU", {
        // Добавляем сокращённое название дня недели.
        weekday: "short",
        // Добавляем число месяца.
        day: "numeric",
        // Добавляем сокращённое название месяца.
        month: "short",
      });
      // Возвращаем HTML одной карточки прогноза.
      return `
        <div class="card-day ${i === 0 ? "today" : ""}">
          <div class="date">${date}</div>
          <div class="emoji">${w.emoji}</div>
          <div class="text">${w.text}</div>
          <div class="temps">${Math.round(daily.temperature_2m_min[i])}° / ${Math.round(daily.temperature_2m_max[i])}°</div>
        </div>`;
    })
    // Склеиваем карточки в одну строку HTML.
    .join("");
}
// Внутри шаблонной строки:
// class="today" применяется к первой карточке; ${...} вставляет значения даты,
// погоды и температур в HTML.

// ===== 5. Избранные города =====
// Сохраняет избранное в памяти браузера и обновляет отображение.
function updateFavorites() {
  // Превращаем массив избранного в строку JSON и сохраняем в localStorage.
  localStorage.setItem("favorites", JSON.stringify(favorites));
  // Перерисовываем список избранных городов.
  showFavorites();
  // Обновляем сердечко у открытого сейчас города.
  updateHeart();
}

// Сердечко: ♥ если город уже в избранном, иначе ♡.
function updateHeart() {
  // Проверяем, есть ли в избранном город с таким же именем.
  const isFav = favorites.some((f) => f.name === currentCity?.name);
  // Меняем символ сердечка в кнопке.
  $("#favBtn").textContent = isFav ? "♥" : "♡";
  // Добавляем или убираем класс active для изменения оформления.
  $("#favBtn").classList.toggle("active", isFav);
}

// Рисует список избранных городов.
function showFavorites() {
  // Находим список городов в HTML.
  const list = $("#favList");
  // Удаляем старые элементы списка перед перерисовкой.
  list.innerHTML = "";

  // Если список пуст…
  if (favorites.length === 0) {
    // …показываем подсказку и прекращаем выполнение функции.
    list.innerHTML = `<li class="empty">Пока пусто. Нажмите ♡ рядом с городом, чтобы добавить.</li>`;
    return;
  }

  // Перебираем все сохранённые города.
  favorites.forEach((place) => {
    // Создаём новый элемент списка <li>.
    const li = document.createElement("li");
    // Добавляем ему CSS-класс для оформления.
    li.className = "fav-item";
    // Заполняем элемент кнопкой открытия города, страной и кнопкой удаления.
    li.innerHTML = `
      <button class="fav-open">
        <span class="fav-name">${place.name}</span>
        <span class="fav-country">${place.country || ""}</span>
      </button>
      <span class="fav-temp"></span>
      <button class="fav-remove" aria-label="Убрать из избранного">×</button>`;

    // Клик по названию города загружает его погоду.
    li.querySelector(".fav-open").addEventListener("click", () => run(() => loadWeather(place)));
    // Клик по крестику удаляет город из избранного.
    li.querySelector(".fav-remove").addEventListener("click", () => {
      // Создаём новый список без удаляемого города.
      favorites = favorites.filter((f) => f !== place);
      // Сохраняем изменённый список и обновляем экран.
      updateFavorites();
    });

    // Добавляем готовый элемент в список на странице.
    list.appendChild(li);
    // Загружаем и показываем текущую температуру рядом с этим городом.
    showFavTemp(place, li.querySelector(".fav-temp"));
  });
}

// Загружает и показывает температуру рядом с городом в списке.
async function showFavTemp(place, el) {
  try {
    // Собирает запрос погоды для координат избранного города.
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,weather_code`;
    // Отправляет запрос и читает JSON-ответ.
    const data = await (await fetch(url)).json();
    // Показывает эмодзи и округлённую температуру в элементе списка.
    el.textContent = getWeather(data.current.weather_code).emoji + " " + Math.round(data.current.temperature_2m) + "°C";
  } catch (e) {
    // Если запрос не удался, оставляем температуру пустой.
  }
}

// ===== 6. Кнопки =====
// Находит кнопку поиска и запускает обработчик при нажатии.
$("#searchBtn").addEventListener("click", () => {
  // Берёт введённый текст и удаляет пробелы по краям.
  const city = $("#cityInput").value.trim();
  // Если поле пустое, показывает ошибку и прекращает обработчик.
  if (!city) return showError("Введите название города");
  // Запускает поиск с индикатором загрузки и обработкой ошибок.
  run(() => searchCity(city));
});

// При нажатии клавиши в поле города выполняется этот обработчик.
$("#cityInput").addEventListener("keydown", (e) => {
  // Если нажали Enter, программно нажимаем кнопку поиска.
  if (e.key === "Enter") $("#searchBtn").click();
});

// При нажатии кнопки геолокации запрашиваем координаты браузера.
$("#geoBtn").addEventListener("click", () => {
  // Браузер вызывает первую функцию при успехе и вторую при ошибке.
  navigator.geolocation.getCurrentPosition(
    // При успехе передаём координаты функции поиска погоды.
    (pos) => run(() => weatherByCoords(pos.coords)),
    // При отказе или ошибке показываем понятное сообщение.
    () => showError("Не удалось определить местоположение. Разрешите доступ в браузере.")
  );
});

// Нажатие сердечка добавляет текущий город в избранное или удаляет его.
$("#favBtn").addEventListener("click", () => {
  // Проверяем, находится ли текущий город уже в списке.
  if (favorites.some((f) => f.name === currentCity.name)) {
    // Если находится, оставляем в списке все остальные города.
    favorites = favorites.filter((f) => f.name !== currentCity.name);
  } else {
    // Если не находится, добавляем текущий город в список.
    favorites.push(currentCity);
  }
  // Сохраняем изменение и обновляем список и сердечко.
  updateFavorites();
});

// ===== 7. Старт =====
// При запуске страницы отображаем список избранного из localStorage.
showFavorites();
// Сразу загружаем погоду для Бишкека.
run(() => searchCity("Bishkek"));