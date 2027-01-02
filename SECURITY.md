# Security policy

## Reporting a vulnerability

Report security issues privately through GitHub Security Advisories:
**https://github.com/javierbeaumont/izartu/security/advisories/new**

Please include:
- A description of the issue
- Steps to reproduce
- The commit you are running (`git rev-parse HEAD`)
- Your PHP and MySQL versions
- Your suggested fix, if any

I'll acknowledge receipt within 5 business days and aim to have a fix or mitigation released within 30 days for
confirmed issues.

Do **not** open a public GitHub issue for security-sensitive reports.

## Supported versions

Only the latest release receives security fixes; its image is rebuilt in place, with the same code, when Alpine fixes
one of the image's packages, the image's PHP gets a patch or a newer version, or the image itself is fixed.

izartu is self-hosted, so keeping your PHP, MySQL and web server patched is part of running it safely. The supported
versions of each are listed in the [README](README.md#requirements).

## Verifying the image

The container image on Docker Hub and GHCR is built by the [Container images](.github/workflows/container-images.yml)
workflow, which [Container watch](.github/workflows/container-watch.yml) also calls to rebuild it. Two workflows that
Container images calls sign with Sigstore:

- [image-publish.yml](.github/workflows/image-publish.yml): the provenance of each publication and the SBOM of each
  platform's image.
- [image-release.yml](.github/workflows/image-release.yml): a release's source archive and `compose.yaml`.

In a certificate, the signer is the workflow that signed, and the build configuration is the one the run started from.

With the [GitHub CLI](https://cli.github.com), this checks that an image was signed by a workflow of this repository:

```sh
gh attestation verify oci://docker.io/javierbeaumont/izartu:<tag> --repo javierbeaumont/izartu
```

On GHCR, the image is `ghcr.io/javierbeaumont/izartu`. A platform's SBOM is checked the same way, on its image's digest
(`docker buildx imagetools inspect` lists them) and with `--predicate-type https://spdx.dev/Document/v2.3`. A release's
source archive and `compose.yaml` are checked on the downloaded file:

```sh
gh attestation verify izartu-<version>.tar.gz --repo javierbeaumont/izartu
```

The image's labels name:

- `org.izartu.packaging`: the commit of `main` whose packaging built it, also named by the provenance.
- `org.opencontainers.image.revision`: the release's commit.
- `org.izartu.php.version`: its PHP version, the newest patch when it was built.
- `org.izartu.php.sha256`: the sha256 of that PHP's source on php.net.
