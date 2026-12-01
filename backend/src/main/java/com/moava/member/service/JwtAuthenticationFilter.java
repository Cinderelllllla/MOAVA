package com.moava.member.service;

import java.io.IOException;
import java.util.List;

import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import com.moava.member.mapper.MemberMapper;
import com.moava.member.dto.MemberResponse;
import com.moava.admin.mapper.AdminAuthMapper;

@Component 
public class JwtAuthenticationFilter extends OncePerRequestFilter {
    // This class is currently empty, but it can be used to implement JWT authentication logic in the future.
    private final JwtTokenProvider jwtTokenProvider;
    private final MemberMapper memberMapper;
    private final AdminAuthMapper adminAuthMapper;
    public JwtAuthenticationFilter(JwtTokenProvider jwtTokenProvider, MemberMapper memberMapper, AdminAuthMapper adminAuthMapper) {
        this.jwtTokenProvider = jwtTokenProvider;
        this.memberMapper = memberMapper;
        this.adminAuthMapper = adminAuthMapper;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String uri = request.getRequestURI();
        return uri != null && (uri.startsWith("/oauth/2.0/") || uri.startsWith("/v2.0/"));
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws IOException, ServletException {
        // This method can be implemented to extract and validate JWT tokens from incoming requests.
        String header = request.getHeader("Authorization");
        if(header == null || !header.startsWith("Bearer ")) {
            filterChain.doFilter(request, response);
            return;
        }
        String token = header.substring(7);
        try{
            if(!jwtTokenProvider.isValid(token)) {
                unauthorized(response);
                return;
            }
            String id = jwtTokenProvider.getId(token);
            String role = jwtTokenProvider.getRole(token);
            if(!"MEMBER".equals(role) && !"ADMIN".equals(role)){
                unauthorized(response);
                return;
            }
            if("MEMBER".equals(role)){
                MemberResponse member = memberMapper.findById(Long.valueOf(id));
                if(member == null || !"ACTIVE".equals(member.status())){
                    SecurityContextHolder.clearContext();
                    unauthorized(response);
                    return;
                }
            }
            if ("ADMIN".equals(role)) {
                Long adminId;
                try {
                    adminId = Long.valueOf(id);
                } catch (NumberFormatException e) {
                    unauthorized(response);
                    return;
                }
                if (adminAuthMapper.countActiveById(adminId) != 1) {
                    SecurityContextHolder.clearContext();
                    unauthorized(response);
                    return;
                }
            }
            var authentication = new UsernamePasswordAuthenticationToken(id, null, List.of(new SimpleGrantedAuthority("ROLE_" + role)));
            SecurityContextHolder.getContext().setAuthentication(authentication);
        } catch (Exception e) {
            unauthorized(response);
            return;
        }
        filterChain.doFilter(request, response);
    }

    private void unauthorized(HttpServletResponse response)throws IOException{
        SecurityContextHolder.clearContext();
        response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
        response.setContentType("application/json;charset=UTF-8");
        response.getWriter().write("{\"message\":\"로그인 정보가 만료되었거나 유효하지않습니다. 다시 로그인해 주세요.\"}");
    }
}