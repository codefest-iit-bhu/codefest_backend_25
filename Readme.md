# Codefest'25 - IIT (BHU)

This is the backend for Codefest'25, fest conducted by CSE department of IIT (BHU) Varanasi.

## Setup

- Fork the repository into your account
- Clone the forked repository
- Install the dependencies using the following command:

  ```bash
  npm i
  ```

- Create a .env in the root folder using the .env.example given.
- Point the application at a MongoDB replica set or sharded cluster. CA application
  updates, signup completion, and team or member removal use transactions. For local
  development, a single-node replica set is sufficient. Set
  `LOCAL_MONGO_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0` if the local
  replica set is named `rs0`.
- Run the development server using:
  ```bash
  npm run dev
  ```
- Open `http://localhost:{PORT}/api-docs` to see the API documentation

## API tests

Run `npm ci` and `npm test` to run the API, auth, and signup tests.
The suite supplies its own JWT and OAuth values, mocks Google and SES email, and
starts a disposable single-node MongoDB replica set on loopback. It runs without a `.env`
file or a hosted database. MongoDB Memory Server downloads its binary on
the first run. Set `MONGOMS_SYSTEM_BINARY` to use a local `mongod`.
See [tests/README.md](tests/README.md) for individual commands.

## Contribution

- Create a branch for the task you're assigned with
- Make changes in that branch
- Commit your changes and push to the your forked repo.
- Open a pull request to the upstream (this main repo) and wait for a maintainer to merge your PR.

- Every now and then, do `git fetch --all` and `git rebase upstream/main` to keep your fork synced with the upstream.

- If you can't see upstream in `git remote -v`, do `git remote add upstream "https://github.com/codefest-iit-bhu/codefest_backend_25"` to add the upstream
