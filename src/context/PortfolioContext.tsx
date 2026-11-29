"use client";

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  ReactNode,
} from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { axiosInstance } from "../util/axiosInstance";
import {
  Profile,
  Repo,
  Follower,
  StarredItem,
  PortfolioContextType,
} from "../types";

const PortfolioContext = createContext<PortfolioContextType | undefined>(
  undefined
);

const CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours
const LOADING_OVERVIEW = "TG9hZGluZy4uLg==";

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

function getCachedEntry<T>(key: string): { data: T | null; isFresh: boolean } {
  if (typeof window === "undefined") return { data: null, isFresh: false };
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return { data: null, isFresh: false };
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (
      parsed &&
      typeof parsed === "object" &&
      "data" in parsed &&
      typeof parsed.timestamp === "number"
    ) {
      return {
        data: parsed.data,
        isFresh: Date.now() - parsed.timestamp < CACHE_TTL,
      };
    }
    return { data: null, isFresh: false };
  } catch {
    return { data: null, isFresh: false };
  }
}

function setCachedEntry<T>(key: string, data: T): void {
  if (typeof window === "undefined") return;
  try {
    const entry: CacheEntry<T> = { data, timestamp: Date.now() };
    localStorage.setItem(key, JSON.stringify(entry));
  } catch {}
}

async function fetchPaginatedGitHubList<T>(
  buildUrl: (page: number) => string,
  maxPages = 3
): Promise<T[]> {
  const results: T[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const res = await axiosInstance.get(buildUrl(page));
    const items = Array.isArray(res?.data) ? (res.data as T[]) : [];
    results.push(...items);
    if (items.length < 100) break;
  }
  return results;
}

export function PortfolioProvider({ children }: { children: ReactNode }) {
  const username = "wapborhan";
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [isPageLoading, setIsPageLoading] = useState(true);
  const prevRoute = useRef<string>("");

  const [overview, setOverview] = useState<string>(LOADING_OVERVIEW);
  const [profile, setProfile] = useState<Profile>({});
  const [repos, setRepos] = useState<Repo[] | null>(null);
  const [followers, setFollowers] = useState<Follower[] | null>(null);
  const [following, setFollowing] = useState<Follower[] | null>(null);
  const [starred, setStarred] = useState<StarredItem[] | null>(null);

  // Preloader on initial mount
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsPageLoading(false);
    }, 500);
    return () => clearTimeout(timer);
  }, []);

  // Preloader on route / page query change
  useEffect(() => {
    const currentRoute = `${pathname || ""}?${searchParams?.toString() || ""}`;
    if (prevRoute.current && prevRoute.current !== currentRoute) {
      setIsPageLoading(true);
      const timer = setTimeout(() => {
        setIsPageLoading(false);
      }, 450);
      prevRoute.current = currentRoute;
      return () => clearTimeout(timer);
    }
    prevRoute.current = currentRoute;
  }, [pathname, searchParams]);

  // Load from localStorage and fetch once when cache is missing or expired
  useEffect(() => {
    // 1. Overview Data
    const cachedOverview = getCachedEntry<string>("wapborhan_overview");
    if (cachedOverview.data && cachedOverview.data !== LOADING_OVERVIEW) {
      setOverview(cachedOverview.data);
    }
    if (!cachedOverview.isFresh || !cachedOverview.data) {
      axiosInstance
        .get(`/repos/${username}/${username}/contents/README.md`)
        .then((res) => {
          const content = res?.data?.content || "";
          if (content) {
            setOverview(content);
            setCachedEntry("wapborhan_overview", content);
          } else {
            setOverview((prev) => (prev && prev !== LOADING_OVERVIEW ? prev : ""));
          }
        })
        .catch(() => {
          setOverview((prev) => (prev && prev !== LOADING_OVERVIEW ? prev : ""));
        });
    }

    // 2. Profile Data
    const cachedProfile = getCachedEntry<Profile>("wapborhan_profile");
    if (cachedProfile.data && cachedProfile.data.login) {
      setProfile(cachedProfile.data);
    }
    if (!cachedProfile.isFresh || !cachedProfile.data?.login) {
      axiosInstance
        .get(`/users/${username}`)
        .then((res) => {
          const data = res?.data;
          if (data && data.login) {
            setProfile(data);
            setCachedEntry("wapborhan_profile", data);
          }
        })
        .catch(() => {
          setProfile((prev) => prev || {});
        });
    }

    // 3. Repos Data (paginated up to 3 pages)
    const cachedRepos = getCachedEntry<Repo[]>("wapborhan_repos");
    if (Array.isArray(cachedRepos.data)) {
      setRepos(cachedRepos.data);
    }
    if (!cachedRepos.isFresh || !Array.isArray(cachedRepos.data)) {
      fetchPaginatedGitHubList<Repo>(
        (page) =>
          `/users/${username}/repos?page=${page}&per_page=100&sort=created&type=owner`
      )
        .then((allRepos) => {
          setRepos(allRepos);
          setCachedEntry("wapborhan_repos", allRepos);
        })
        .catch(() => {
          setRepos((prev) => (prev !== null ? prev : []));
        });
    }

    // 4. Followers Data
    const cachedFollowers = getCachedEntry<Follower[]>("wapborhan_followers");
    if (Array.isArray(cachedFollowers.data)) {
      setFollowers(cachedFollowers.data);
    }
    if (!cachedFollowers.isFresh || !Array.isArray(cachedFollowers.data)) {
      axiosInstance
        .get(`/users/${username}/followers?page=1&per_page=100`)
        .then((res) => {
          const data = Array.isArray(res?.data) ? res.data : [];
          setFollowers(data);
          setCachedEntry("wapborhan_followers", data);
        })
        .catch(() => {
          setFollowers((prev) => (prev !== null ? prev : []));
        });
    }

    // 5. Following Data
    const cachedFollowing = getCachedEntry<Follower[]>("wapborhan_following");
    if (Array.isArray(cachedFollowing.data)) {
      setFollowing(cachedFollowing.data);
    }
    if (!cachedFollowing.isFresh || !Array.isArray(cachedFollowing.data)) {
      axiosInstance
        .get(`/users/${username}/following?page=1&per_page=100`)
        .then((res) => {
          const data = Array.isArray(res?.data) ? res.data : [];
          setFollowing(data);
          setCachedEntry("wapborhan_following", data);
        })
        .catch(() => {
          setFollowing((prev) => (prev !== null ? prev : []));
        });
    }

    // 6. Starred Data (paginated up to 3 pages)
    const cachedStarred = getCachedEntry<StarredItem[]>("wapborhan_starred");
    if (Array.isArray(cachedStarred.data)) {
      setStarred(cachedStarred.data);
    }
    if (!cachedStarred.isFresh || !Array.isArray(cachedStarred.data)) {
      fetchPaginatedGitHubList<StarredItem>(
        (page) => `/users/${username}/starred?page=${page}&per_page=100`
      )
        .then((allStarred) => {
          setStarred(allStarred);
          setCachedEntry("wapborhan_starred", allStarred);
        })
        .catch(() => {
          setStarred((prev) => (prev !== null ? prev : []));
        });
    }
  }, [username]);

  return (
    <PortfolioContext.Provider
      value={{
        username,
        profile,
        repos,
        starred,
        followers,
        following,
        overview,
        isPageLoading,
        setIsPageLoading,
      }}
    >
      {children}
    </PortfolioContext.Provider>
  );
}

export function usePortfolio() {
  const context = useContext(PortfolioContext);
  if (!context) {
    throw new Error("usePortfolio must be used within a PortfolioProvider");
  }
  return context;
}
