-- The role of the running app in the local compose database, created on its first start. The
-- password is a throwaway value for this local container, not a secret. In production the owner
-- creates the role with a real password (docs/operations.md).
CREATE ROLE wegweiser_app WITH LOGIN PASSWORD 'wegweiser_app';
