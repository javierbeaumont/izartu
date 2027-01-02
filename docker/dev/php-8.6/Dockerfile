FROM composer:2@sha256:e9b7acaf51666397cca0df2e570b7e1bf01a3bb8154737244025b6e215baaa0e AS composer

FROM php:8.6-nts@sha256:81ac9db135b8c8772ca54b4251176aa5faf94ae212c24a5b9accf92836db0800

# The official images leave mbstring out from PHP 8.6 on. mb_ereg_*, which izartu does not use, would need oniguruma.
RUN docker-php-ext-configure mbstring --disable-mbregex \
 && docker-php-ext-install mbstring pdo_mysql

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      git \
      jq \
      unzip \
 && rm -rf /var/lib/apt/lists/*

COPY --from=composer /usr/bin/composer /usr/bin/composer

# composer-require-checker needs PHP 8.4: as a dev dependency of the app, `composer install` would fail on 8.2 and 8.3.
COPY composer.json composer.lock /opt/composer-require-checker/
# It runs without bcmath and intl, required by one of its libraries.
RUN composer install -d /opt/composer-require-checker --ignore-platform-req=ext-bcmath --ignore-platform-req=ext-intl \
 && ln -s /opt/composer-require-checker/vendor/bin/composer-require-checker /usr/local/bin/composer-require-checker
