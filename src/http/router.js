export class Router {
  // Stores all registered routes.
  #routes = [];

  // Registers a route with an HTTP method, path and handler.
  add(method, path, handler) {
    if (typeof method !== "string" || !method.trim()) {
      throw new TypeError("HTTP method must be a non-empty string");
    }

    if (typeof path !== "string" || !path.startsWith("/")) {
      throw new TypeError("Route path must start with /");
    }

    if (typeof handler !== "function") {
      throw new TypeError("Route handler must be a function");
    }

    this.#routes.push({
      method: method.toUpperCase(),
      path,
      handler
    });

    return this;
  }

  // Shortcuts for common HTTP methods.
  get(path, handler) {
    return this.add("GET", path, handler);
  }

  post(path, handler) {
    return this.add("POST", path, handler);
  }

  put(path, handler) {
    return this.add("PUT", path, handler);
  }

  // Finds a matching route and extracts its parameters.
  match(method, pathname) {
    const requestMethod = method.toUpperCase();

    const requestSegments = pathname.split("/").filter(Boolean);

    for (const route of this.#routes) {
      if (route.method !== requestMethod) {
        continue;
      }

      const routeSegments = route.path.split("/").filter(Boolean);

      if (routeSegments.length !== requestSegments.length) {
        continue;
      }

      const params = {};
      let matches = true;

      for (let index = 0; index < routeSegments.length; index += 1) {
        const routeSegment = routeSegments[index];
        const requestSegment = requestSegments[index];

        if (routeSegment.startsWith(":")) {
          const paramName = routeSegment.slice(1);

          if (!paramName) {
            matches = false;
            break;
          }

          params[paramName] = requestSegment;
        } else if (routeSegment !== requestSegment) {
          matches = false;
          break;
        }
      }

      if (matches) {
        return {
          handler: route.handler,
          params
        };
      }
    }

    return null;
  }
}
