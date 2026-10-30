# Production image for the web front (06 §1, ECR "frontend"): nginx serves the built SPA and
# forwards /api/ to the API in the same ECS task.
# Build from the repository root (06 §5 step 1: x86_64):
#   docker build --platform linux/amd64 -f frontend/Dockerfile -t frontend .
# The root is the context because the mock adapter still imports docs/samples/ (03 §3); the samples
# leave the image with the mock in task 25.

FROM node:22.23.4-alpine AS build
WORKDIR /repo/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY docs/samples /repo/docs/samples
COPY frontend/ ./
RUN npm run build

FROM nginx:1.30.6-alpine
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY frontend/nginx-graceful.sh /usr/local/bin/nginx-graceful.sh
COPY --from=build /repo/frontend/dist /usr/share/nginx/html

# ECS stops a container with SIGTERM, on which nginx would drop in-flight requests. The wrapper
# turns SIGTERM (and SIGQUIT) into nginx's graceful SIGQUIT (06 §1).
STOPSIGNAL SIGTERM
ENTRYPOINT ["/usr/local/bin/nginx-graceful.sh"]
