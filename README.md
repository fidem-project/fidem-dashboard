# fidem-dashboard

[![CI](https://github.com/fidem-project/fidem-dashboard/actions/workflows/ci.yml/badge.svg)](https://github.com/fidem-project/fidem-dashboard/actions/workflows/ci.yml)
[![codecov](https://codecov.io/gh/fidem-project/fidem-dashboard/graph/badge.svg)](https://codecov.io/gh/fidem-project/fidem-dashboard)

Сервер и фронтенд дашборда [fidem](https://github.com/fidem-project/fidem). Дашборд показывает запущенные процессы приложений на fidem, а для каждой роли — каталог сообщений, документацию и графы.

Устройство, контракты, команды и статус работ описаны в [спецификации](docs/spec.md).

## Запуск

Образ публикуется в GitHub Container Registry при каждом релизе. Агенты приложений предъявляют токен из `FIDEM_DASHBOARD_TOKEN`:

```sh
docker run -e FIDEM_DASHBOARD_TOKEN=<токен> -p 8000:8000 ghcr.io/fidem-project/fidem-dashboard
```

Дашборд открывается на http://localhost:8000, агент подключается к `ws://<хост>:8000/agent`. Сам дашборд пользователей не проверяет: в продакшене его закрывает reverse proxy с авторизацией, который пропускает агентов к `/agent` без неё. Требования к прокси описаны в [спецификации](docs/spec.md#конфигурация-и-развёртывание).
